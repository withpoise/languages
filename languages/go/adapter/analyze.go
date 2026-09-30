package adapter

import (
	"errors"
	"go/ast"
	"go/parser"
	"go/scanner"
	"go/token"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
)

type analyzeResponse struct {
	ProtocolVersion int      `json:"protocolVersion"`
	Adapter         identity `json:"adapter"`
	Files           []any    `json:"files"`
	Inputs          []string `json:"inputs"`
}

type fileError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Line    int    `json:"line,omitempty"`
}

type failedFile struct {
	Path  string    `json:"path"`
	Error fileError `json:"error"`
}

type analyzedFile struct {
	Path         string        `json:"path"`
	Language     string        `json:"language"`
	Role         string        `json:"role"`
	Declarations []declaration `json:"declarations"`
	Tests        []test        `json:"tests"`
	Annotations  []annotation  `json:"annotations"`
	Dependencies []dependency  `json:"dependencies"`
}

// source is one parsed file: its bytes, its lines, and its syntax tree.
type source struct {
	content []byte
	files   *token.FileSet
	file    *ast.File
	lines   []int // the byte offset at which each line starts
}

func (src *source) line(position token.Pos) int {
	return src.files.Position(position).Line
}

func (src *source) offset(position token.Pos) int {
	return src.files.Position(position).Offset
}

// analyze answers an analyze request with one result per file, sorted by
// path, and the root go.mod as an input when it was read.
func analyze(parsed request) analyzeResponse {
	files := slices.Clone(parsed.files)
	slices.SortFunc(files, func(a, b requestFile) int { return strings.Compare(a.path, b.path) })
	module := &moduleReader{root: parsed.root}
	results := make([]any, 0, len(files))
	for _, file := range files {
		results = append(results, analyzeFile(parsed, file, module))
	}
	return analyzeResponse{
		ProtocolVersion: ProtocolVersion,
		Adapter:         identity{Name: Name, Version: Version},
		Files:           results,
		Inputs:          module.inputs(),
	}
}

// analyzeFile reports one file, or why it cannot be analyzed.
//
// @implements req.goadapter.99add4d768ae Classify files by their extension and name
// @implements req.goadapter.ddda509fc006 Analyze content instead of the file on disk, and report file errors
func analyzeFile(parsed request, file requestFile, module *moduleReader) any {
	if extension := path.Ext(file.path); extension != ".go" {
		message := "the file has no extension, so it belongs to no language of the adapter"
		if extension != "" {
			message = "the extension " + extension + " belongs to no language of the adapter"
		}
		return failedFile{Path: file.path, Error: fileError{Code: "unsupported", Message: message}}
	}
	var content []byte
	if file.content != nil {
		content = []byte(*file.content)
	} else {
		read, err := os.ReadFile(filepath.Join(parsed.root, filepath.FromSlash(file.path)))
		if err != nil {
			message := "the file cannot be read: " + readProblem(err)
			if errors.Is(err, fs.ErrNotExist) {
				message = "the file does not exist"
			}
			return failedFile{Path: file.path, Error: fileError{Code: "unreadable", Message: message}}
		}
		content = read
	}
	files := token.NewFileSet()
	syntax, err := parser.ParseFile(files, file.path, content, parser.ParseComments|parser.SkipObjectResolution)
	if err != nil {
		problem := fileError{Code: "syntax", Message: err.Error()}
		var list scanner.ErrorList
		if errors.As(err, &list) && len(list) > 0 {
			problem.Message, problem.Line = list[0].Msg, list[0].Pos.Line
		}
		return failedFile{Path: file.path, Error: problem}
	}
	src := &source{content: content, files: files, file: syntax, lines: lineStarts(content)}
	role := "code"
	if strings.HasSuffix(path.Base(file.path), "_test.go") {
		role = "test"
	}
	result := analyzedFile{
		Path: file.path, Language: "go", Role: role,
		Declarations: declarations(src),
		Tests:        []test{},
		Dependencies: dependencies(src, module),
	}
	if role == "test" {
		result.Tests = tests(src)
	}
	result.Annotations = annotations(src, parsed.tags, result.Declarations, result.Tests, role)
	return result
}

// readProblem is an error's text without the absolute path it names.
func readProblem(err error) string {
	var pathError *fs.PathError
	if errors.As(err, &pathError) {
		return pathError.Err.Error()
	}
	return err.Error()
}

// lineStarts lists the offset of every line; lines end at '\n' only.
func lineStarts(content []byte) []int {
	starts := []int{0}
	for index, character := range content {
		if character == '\n' {
			starts = append(starts, index+1)
		}
	}
	return starts
}
