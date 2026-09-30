package adapter

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// fileResult is one file of a decoded analyze response.
type fileResult struct {
	Path         string        `json:"path"`
	Error        *fileError    `json:"error"`
	Language     string        `json:"language"`
	Role         string        `json:"role"`
	Declarations []declaration `json:"declarations"`
	Tests        []test        `json:"tests"`
	Annotations  []annotation  `json:"annotations"`
	Dependencies []dependency  `json:"dependencies"`
}

type decodedResponse struct {
	Files  []fileResult `json:"files"`
	Inputs []string     `json:"inputs"`
}

// lines joins source lines with '\n' and a trailing newline.
func lines(texts ...string) string {
	return strings.Join(texts, "\n") + "\n"
}

// writeProject writes files below a new temporary root and returns it.
func writeProject(t *testing.T, files map[string]string) string {
	t.Helper()
	root := t.TempDir()
	for name, content := range files {
		target := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(target, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

// requestBytes is an analyze request for files below root; a file with
// content is sent as content, a file named with nil content is read from disk.
func requestBytes(t *testing.T, root string, files map[string]*string, order []string) []byte {
	t.Helper()
	if order == nil {
		for name := range files {
			order = append(order, name)
		}
		slices.Sort(order)
	}
	list := []map[string]any{}
	for _, name := range order {
		entry := map[string]any{"path": name}
		if content := files[name]; content != nil {
			entry["content"] = *content
		}
		list = append(list, entry)
	}
	data, err := json.Marshal(map[string]any{
		"protocolVersion": 1, "operation": "analyze", "root": root,
		"tags": []string{"implements", "verifies"}, "files": list,
	})
	if err != nil {
		t.Fatal(err)
	}
	return data
}

// analyzeRequest answers a request that must be answered, and decodes it.
func analyzeRequest(t *testing.T, input []byte) decodedResponse {
	t.Helper()
	output, code := Answer(input)
	if code != 0 {
		t.Fatalf("exit code %d: %s", code, output)
	}
	var response decodedResponse
	if err := json.Unmarshal(output, &response); err != nil {
		t.Fatal(err)
	}
	return response
}

// analyzeText analyzes the given files as content, in a new empty root.
func analyzeText(t *testing.T, files map[string]string) decodedResponse {
	t.Helper()
	contents := map[string]*string{}
	for name, content := range files {
		contents[name] = &content
	}
	return analyzeRequest(t, requestBytes(t, t.TempDir(), contents, nil))
}

// analyzeOne analyzes one file given as content and returns its result.
func analyzeOne(t *testing.T, name, content string) fileResult {
	t.Helper()
	response := analyzeText(t, map[string]string{name: content})
	file := response.Files[0]
	if file.Error != nil {
		t.Fatalf("%s: %s: %s", file.Path, file.Error.Code, file.Error.Message)
	}
	return file
}

// summary lists declarations as "kind name exported line-endLine".
func summary(declarations []declaration) []string {
	texts := []string{}
	for _, entry := range declarations {
		exported := "unexported"
		if entry.Exported {
			exported = "exported"
		}
		texts = append(texts, strings.Join([]string{entry.Kind, entry.Name, exported, lineRange(entry.Line, entry.EndLine)}, " "))
	}
	return texts
}

func lineRange(line, end int) string {
	return strconv.Itoa(line) + "-" + strconv.Itoa(end)
}

// bound names what an annotation binds to: the declaration's name, the test's
// title, or "nothing".
func bound(file fileResult, entry annotation) string {
	switch {
	case entry.Binding == nil:
		return "nothing"
	case entry.Binding.Declaration != nil:
		return file.Declarations[*entry.Binding.Declaration].Name
	default:
		return file.Tests[*entry.Binding.Test].TitlePath[0].Title
	}
}

func assertEqual[T any](t *testing.T, got, want T) {
	t.Helper()
	gotJSON, _ := json.MarshalIndent(got, "", "  ")
	wantJSON, _ := json.MarshalIndent(want, "", "  ")
	if string(gotJSON) != string(wantJSON) {
		t.Fatalf("got\n%s\nwant\n%s", gotJSON, wantJSON)
	}
}
