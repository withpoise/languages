// Package adapter is the stele-go language adapter: it answers one request of
// the language-adapter protocol, version 1, for Go files. Answer takes the
// request's bytes and returns the response's bytes and the exit code, so the
// protocol's JSON is the adapter's only interface, whether it runs as the
// stele-language-go executable or is compiled into another program.
package adapter

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

const (
	// Name is the adapter's name in every response.
	Name = "stele-go"
	// Version is the adapter's version, the version of its package.json.
	Version = "0.1.0"
	// ProtocolVersion is the one protocol version the adapter speaks.
	ProtocolVersion = 1
)

var tagPattern = regexp.MustCompile(`^[a-z][a-z-]*$`)

type identity struct {
	Name    string `json:"name"`
	Version string `json:"version"`
}

type language struct {
	ID         string   `json:"id"`
	Extensions []string `json:"extensions"`
}

type describeResponse struct {
	ProtocolVersion  int        `json:"protocolVersion"`
	Adapter          identity   `json:"adapter"`
	ProtocolVersions []int      `json:"protocolVersions"`
	Languages        []language `json:"languages"`
}

type requestError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (err *requestError) Error() string { return err.Code + ": " + err.Message }

type errorResponse struct {
	ProtocolVersions []int        `json:"protocolVersions"`
	Error            requestError `json:"error"`
}

// requestFile is one file of an analyze request; content, when set, replaces
// the file on disk.
type requestFile struct {
	path    string
	content *string
}

type request struct {
	operation string
	root      string
	tags      []string
	files     []requestFile
}

// Answer answers one protocol request: the response and exit code 0, or an
// error response and exit code 2 when the request is refused.
//
// @implements req.goadapter.325de136f239 Refuse invalid requests before reading files, and answer deterministically
func Answer(input []byte) ([]byte, int) {
	parsed, err := parseRequest(input)
	if err != nil {
		var refusal *requestError
		if !errors.As(err, &refusal) {
			refusal = &requestError{Code: "invalid-request", Message: err.Error()}
		}
		return encode(errorResponse{ProtocolVersions: []int{ProtocolVersion}, Error: *refusal}), 2
	}
	if parsed.operation == "describe" {
		return encode(describe()), 0
	}
	return encode(analyze(parsed)), 0
}

// describe is the adapter's description: the language go with .go files.
//
// @implements req.goadapter.99add4d768ae Describe Go
func describe() describeResponse {
	return describeResponse{
		ProtocolVersion:  ProtocolVersion,
		Adapter:          identity{Name: Name, Version: Version},
		ProtocolVersions: []int{ProtocolVersion},
		Languages:        []language{{ID: "go", Extensions: []string{".go"}}},
	}
}

// encode writes a response in its fields' order, without escaping markup
// characters, with one trailing newline.
func encode(value any) []byte {
	var buffer bytes.Buffer
	encoder := json.NewEncoder(&buffer)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		panic(err)
	}
	return buffer.Bytes()
}

func invalid(format string, values ...any) error {
	return &requestError{Code: "invalid-request", Message: fmt.Sprintf(format, values...)}
}

// object is one JSON object being read; rest reports the fields that no read
// asked for.
type object struct {
	fields map[string]any
	seen   map[string]bool
	where  string
}

func (value object) at(name string) string {
	if value.where == "" {
		return name
	}
	return value.where + "." + name
}

func (value object) get(name string, required bool) (any, bool, error) {
	value.seen[name] = true
	field, present := value.fields[name]
	if !present && required {
		return nil, false, invalid("%s is required", value.at(name))
	}
	return field, present, nil
}

func (value object) text(name string) (string, error) {
	field, _, err := value.get(name, true)
	if err != nil {
		return "", err
	}
	text, ok := field.(string)
	if !ok {
		return "", invalid("%s must be a string", value.at(name))
	}
	return text, nil
}

func (value object) list(name string) ([]any, error) {
	field, _, err := value.get(name, true)
	if err != nil {
		return nil, err
	}
	items, ok := field.([]any)
	if !ok {
		return nil, invalid("%s must be an array", value.at(name))
	}
	return items, nil
}

func (value object) rest() error {
	for _, name := range sortedKeys(value.fields) {
		if !value.seen[name] {
			return invalid("%s is not a field of the protocol", value.at(name))
		}
	}
	return nil
}

func sortedKeys(fields map[string]any) []string {
	keys := make([]string, 0, len(fields))
	for key := range fields {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}

func asObject(value any, where string) (object, error) {
	fields, ok := value.(map[string]any)
	if !ok {
		label := where
		if label == "" {
			label = "the request"
		}
		return object{}, invalid("%s must be an object", label)
	}
	return object{fields: fields, seen: map[string]bool{}, where: where}, nil
}

// parseRequest reads a request strictly, in the protocol's order: one JSON
// value, its version, its operation, then every other field, all before any
// file is read.
func parseRequest(input []byte) (request, error) {
	decoder := json.NewDecoder(bytes.NewReader(input))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return request{}, invalid("not JSON: %v", err)
	}
	if len(bytes.TrimLeft(input[decoder.InputOffset():], " \t\r\n")) > 0 {
		return request{}, invalid("not JSON: content after the first value")
	}
	document, err := asObject(value, "")
	if err != nil {
		return request{}, err
	}
	field, _, err := document.get("protocolVersion", true)
	if err != nil {
		return request{}, err
	}
	number, ok := field.(json.Number)
	version, conversion := number.Int64()
	if !ok || conversion != nil {
		return request{}, invalid("protocolVersion must be an integer")
	}
	if version != ProtocolVersion {
		return request{}, &requestError{
			Code: "unsupported-version", Message: fmt.Sprintf("protocol version %d is not supported", version),
		}
	}
	var parsed request
	if parsed.operation, err = document.text("operation"); err != nil {
		return request{}, err
	}
	switch parsed.operation {
	case "describe":
	case "analyze":
		if err := readAnalyze(document, &parsed); err != nil {
			return request{}, err
		}
	default:
		return request{}, &requestError{
			Code: "unsupported-operation", Message: fmt.Sprintf("operation %q is not supported", parsed.operation),
		}
	}
	return parsed, document.rest()
}

func readAnalyze(document object, parsed *request) error {
	var err error
	if parsed.root, err = document.text("root"); err != nil {
		return err
	}
	if !filepath.IsAbs(parsed.root) {
		return invalid("root %q must be an absolute path", parsed.root)
	}
	tags, err := document.list("tags")
	if err != nil {
		return err
	}
	for index, item := range tags {
		tag, ok := item.(string)
		if !ok || !tagPattern.MatchString(tag) {
			return invalid("tags[%d] must be lowercase letters and '-'", index)
		}
		if index > 0 && parsed.tags[index-1] >= tag {
			return invalid("tags must be sorted and unique; %q follows %q", tag, parsed.tags[index-1])
		}
		parsed.tags = append(parsed.tags, tag)
	}
	files, err := document.list("files")
	if err != nil {
		return err
	}
	if len(files) == 0 {
		return invalid("files must list at least one file")
	}
	seen := map[string]bool{}
	for index, item := range files {
		file, err := readRequestFile(item, fmt.Sprintf("files[%d]", index))
		if err != nil {
			return err
		}
		if seen[file.path] {
			return invalid("files[%d].path %q is listed twice", index, file.path)
		}
		seen[file.path] = true
		parsed.files = append(parsed.files, file)
	}
	return nil
}

func readRequestFile(item any, where string) (requestFile, error) {
	value, err := asObject(item, where)
	if err != nil {
		return requestFile{}, err
	}
	var file requestFile
	if file.path, err = value.text("path"); err != nil {
		return requestFile{}, err
	}
	if !cleanRelative(file.path) {
		return requestFile{}, invalid("%s %q must be a clean relative path", value.at("path"), file.path)
	}
	if field, present, _ := value.get("content", false); present {
		content, ok := field.(string)
		if !ok {
			return requestFile{}, invalid("%s must be a string", value.at("content"))
		}
		file.content = &content
	}
	return file, value.rest()
}

// cleanRelative reports whether a path is relative to the root, uses '/', is
// clean, and never leaves the root.
func cleanRelative(name string) bool {
	return name != "" && name != "." && !strings.HasPrefix(name, "/") && !strings.Contains(name, `\`) &&
		path.Clean(name) == name && name != ".." && !strings.HasPrefix(name, "../")
}
