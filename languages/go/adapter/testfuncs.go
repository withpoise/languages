package adapter

import (
	"cmp"
	"go/ast"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

type title struct {
	Title string `json:"title"`
}

type test struct {
	Kind      string  `json:"kind"`
	TitlePath []title `json:"titlePath"`
	Line      int     `json:"line"`
	EndLine   int     `json:"endLine"`
}

// tests reports the test functions `go test` runs in a test file, each with
// the title path of its own name.
//
// @implements req.goadapter.a72a78c9feea Report the test functions go test runs
func tests(src *source) []test {
	testing := testingNames(src.file)
	found := []test{}
	for _, decl := range src.file.Decls {
		function, ok := decl.(*ast.FuncDecl)
		if !ok || !isTestFunction(function, testing) {
			continue
		}
		found = append(found, test{
			Kind:      "test",
			TitlePath: []title{{Title: function.Name.Name}},
			Line:      src.line(function.Pos()),
			EndLine:   src.line(function.End()),
		})
	}
	slices.SortStableFunc(found, func(a, b test) int {
		return cmp.Or(cmp.Compare(a.Line, b.Line), cmp.Compare(b.EndLine, a.EndLine),
			cmp.Compare(a.TitlePath[0].Title, b.TitlePath[0].Title))
	})
	return found
}

// testingNames lists the names under which a file imports the testing
// package: "testing", an alias, or "." for a dot import.
func testingNames(file *ast.File) map[string]bool {
	names := map[string]bool{}
	for _, spec := range file.Imports {
		if importPath, err := strconv.Unquote(spec.Path.Value); err != nil || importPath != "testing" {
			continue
		}
		switch {
		case spec.Name == nil:
			names["testing"] = true
		case spec.Name.Name != "_":
			names[spec.Name.Name] = true
		}
	}
	return names
}

// isTestFunction mirrors `go test`: a top-level function without receiver,
// type parameters, or results, named Test or Test followed by a rune that is
// not lowercase, whose only parameter is a *T of the testing package under the
// name the file imports it as.
func isTestFunction(function *ast.FuncDecl, testing map[string]bool) bool {
	name := function.Name.Name
	if function.Recv != nil || function.Type.TypeParams.NumFields() > 0 || function.Type.Results.NumFields() > 0 ||
		!strings.HasPrefix(name, "Test") {
		return false
	}
	if next, _ := utf8.DecodeRuneInString(name[len("Test"):]); next != utf8.RuneError && unicode.IsLower(next) {
		return false
	}
	parameters := function.Type.Params.List
	if len(parameters) != 1 || len(parameters[0].Names) > 1 {
		return false
	}
	pointer, ok := parameters[0].Type.(*ast.StarExpr)
	if !ok {
		return false
	}
	switch typed := pointer.X.(type) {
	case *ast.Ident:
		return testing["."] && typed.Name == "T"
	case *ast.SelectorExpr:
		qualifier, ok := typed.X.(*ast.Ident)
		return ok && testing[qualifier.Name] && typed.Sel.Name == "T"
	}
	return false
}
