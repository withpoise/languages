package adapter

import (
	"strings"
	"testing"
)

// @verifies scn.goadapter.ea8e60213013.unit
func TestClassifyTestFilesByTheirName(t *testing.T) {
	source := lines("package cart", "", `import "testing"`, "", "func TestAdd(t *testing.T) {}")
	response := analyzeText(t, map[string]string{
		"cart/cart.go": source, "cart/cart_test.go": source, "cart/testing.go": source,
	})
	roles := []string{}
	for _, file := range response.Files {
		titles := []string{}
		for _, entry := range file.Tests {
			titles = append(titles, entry.TitlePath[0].Title)
		}
		roles = append(roles, file.Path+" "+file.Role+" ["+strings.Join(titles, ",")+"] "+file.Declarations[0].Name)
	}
	assertEqual(t, roles, []string{
		"cart/cart.go code [] TestAdd",
		"cart/cart_test.go test [TestAdd] TestAdd",
		"cart/testing.go code [] TestAdd",
	})
}

// @verifies scn.goadapter.466934497f1f.unit
func TestReportAnotherLanguagesFileAsUnsupported(t *testing.T) {
	response := analyzeText(t, map[string]string{"cart/cart.py": "cart = 1\n", "Makefile": "all:\n"})
	assertEqual(t, response.Files[1], fileResult{
		Path:  "cart/cart.py",
		Error: &fileError{Code: "unsupported", Message: "the extension .py belongs to no language of the adapter"},
	})
	assertEqual(t, response.Files[0].Error.Code, "unsupported")
}

// @verifies scn.goadapter.06166cc5d4bc.unit
func TestNameMethodsAfterTheirReceiversBaseType(t *testing.T) {
	file := analyzeOne(t, "cart/cart.go", lines(
		"package cart",
		"",
		"func (cart *Cart) Add() {}",
		"",
		"func (Cart) size() {}",
		"",
		"func (box *Box[K, V]) Get() {}",
		"",
		"func (list (*List)) Len() {}",
		"",
		"func (Cart) _() {}",
	))
	assertEqual(t, summary(file.Declarations), []string{
		"method Cart.Add exported 3-3",
		"method Cart.size unexported 5-5",
		"method Box.Get exported 7-7",
		"method List.Len exported 9-9",
	})
}

// @verifies scn.goadapter.ab40ffc69252.unit
func TestReportEachNameOfAGroupAsItsOwnDeclaration(t *testing.T) {
	file := analyzeOne(t, "cart/cart.go", lines(
		"package cart",
		"",
		`import "errors"`,
		"",
		"const MaxItems = 50",
		"",
		"var (",
		"\tminItems, spare = 1, 2",
		"\t_ = MaxItems",
		"",
		"\tErrFull = errors.New(",
		`		"full",`,
		"\t)",
		")",
		"",
		"type (",
		"\tShopper interface{ Fill() }",
		")",
		"",
		"var single, other = 1,",
		"\t2",
	))
	assertEqual(t, summary(file.Declarations), []string{
		"constant MaxItems exported 5-5",
		"variable minItems unexported 8-8",
		"variable spare unexported 8-8",
		"variable ErrFull exported 11-13",
		"interface Shopper exported 17-17",
		"variable other unexported 20-21",
		"variable single unexported 20-21",
	})
}

// @verifies scn.goadapter.7a2bb6d9666a.unit
func TestReportOnlyTheFunctionsGoTestRuns(t *testing.T) {
	file := analyzeOne(t, "cart/cart_test.go", lines(
		"package cart",
		"",
		`import "testing"`,
		"",
		"type suite struct{}",
		"",
		"func TestAdd(t *testing.T) {",
		"}",
		"func Test(t *testing.T) {}",
		"// @verifies scn.cart.1a2b3c4d5e6f.unit",
		"func Testlower(t *testing.T) {}",
		"func TestBench(b *testing.B) {}",
		"func TestTwo(t *testing.T, n int) {}",
		"func TestResult(t *testing.T) error { return nil }",
		"func TestGeneric[T any](t *testing.T) {}",
		"func (s suite) TestMethod(t *testing.T) {}",
		"func TestMain(m *testing.M) {}",
		"func Test_underscore(*testing.T) {}",
	))
	titles := []string{}
	for _, entry := range file.Tests {
		titles = append(titles, entry.TitlePath[0].Title+" "+lineRange(entry.Line, entry.EndLine))
	}
	assertEqual(t, titles, []string{"TestAdd 7-8", "Test 9-9", "Test_underscore 18-18"})
	assertEqual(t, len(file.Declarations), 11)
	assertEqual(t, bound(file, file.Annotations[0]), "nothing")
}

// @verifies scn.goadapter.13f8f7484b85.unit
func TestRecognizeTheTestingPackageUnderAnotherName(t *testing.T) {
	response := analyzeText(t, map[string]string{
		"cart/aliased_test.go": lines("package cart", "", `import tst "testing"`, "", "func TestAliased(t *tst.T) {}"),
		"cart/dotted_test.go":  lines("package cart", "", `import . "testing"`, "", "func TestDotted(t *T) {}"),
		"cart/other_test.go": lines(
			"package cart",
			"",
			"import (",
			`	"testing"`,
			"",
			`	other "example.com/shop/other"`,
			")",
			"",
			"func TestOther(t *other.T) {}",
			"func TestPlain(t *T) {}",
			"var _ = testing.Short",
		),
	})
	titles := []string{}
	for _, file := range response.Files {
		for _, entry := range file.Tests {
			titles = append(titles, entry.TitlePath[0].Title)
		}
	}
	assertEqual(t, titles, []string{"TestAliased", "TestDotted"})
}

// @verifies scn.goadapter.c91ebd3f97d4.unit
func TestIgnoreAnnotationsInStringLiterals(t *testing.T) {
	file := analyzeOne(t, "order/order.go", lines(
		"package order",
		"",
		`var message = "// @implements req.order.7a8b9c0d1e2f in a string"`,
		"",
		"var raw = `",
		"// @implements req.order.8b9c0d1e2f3a in a raw string",
		"/* @implements req.order.9c0d1e2f3a4b in a raw block */",
		"`",
		"",
		"func Next() {}",
	))
	assertEqual(t, file.Annotations, []annotation{})
}

// @verifies scn.goadapter.bcf23f3ece9e.unit
func TestBindAcrossCommentLinesButNotAcrossSevenBlankLines(t *testing.T) {
	source := []string{"package order", "", "// @implements req.order.1a2b3c4d5e6f Documented"}
	for range 4 {
		source = append(source, "// a comment line")
	}
	source = append(source, "/*", "a block", "*/", "  // indented", "func Documented() {}", "", "// @implements req.order.2b3c4d5e6f7a Too far")
	for range 7 {
		source = append(source, "")
	}
	source = append(source, "func TooFar() {}", "", "// @implements req.order.3c4d5e6f7a8b Inline", "/* before */ func Inline() {}")
	file := analyzeOne(t, "order/order.go", lines(source...))
	targets := []string{}
	for _, entry := range file.Annotations {
		targets = append(targets, entry.Text+" -> "+bound(file, entry))
	}
	assertEqual(t, targets, []string{
		"req.order.1a2b3c4d5e6f Documented -> Documented",
		"req.order.2b3c4d5e6f7a Too far -> nothing",
		"req.order.3c4d5e6f7a8b Inline -> Inline",
	})
}

// @verifies scn.goadapter.c052403411bc.unit
func TestKeepByteColumnsInBlockCommentsAndCRLFFiles(t *testing.T) {
	source := strings.Join([]string{
		"package order",
		"",
		`var greeting = "héllo" /* @implements req.order.8f9a0b1c2d3e After text */`,
		"func Greet() {}",
		"/*",
		"   @implements\treq.order.9a0b1c2d3e4f Multi-line   ",
		"   @verifies scn.order.0b1c2d3e4f5a.unit First @implements req.order.1c2d3e4f5a6b Second",
		"*/",
		"func Legacy() {}",
		"",
	}, "\r\n")
	file := analyzeOne(t, "order/order.go", source)
	found := []string{}
	for _, entry := range file.Annotations {
		found = append(found, strings.Join([]string{
			entry.Tag, "[" + entry.Text + "]", lineRange(entry.Line, entry.Column), bound(file, entry),
		}, " "))
	}
	assertEqual(t, found, []string{
		"implements [req.order.8f9a0b1c2d3e After text] 3-28 Greet",
		"implements [req.order.9a0b1c2d3e4f Multi-line] 6-4 Legacy",
		"verifies [scn.order.0b1c2d3e4f5a.unit First] 7-4 Legacy",
		"implements [req.order.1c2d3e4f5a6b Second] 7-48 Legacy",
	})
}

// @verifies scn.goadapter.2077fd6dcb9b.unit
func TestAnalyzeUnsavedContentInsteadOfTheFileOnDisk(t *testing.T) {
	root := writeProject(t, map[string]string{"cart.go": lines("package cart", "", "func Old() {}")})
	saved := lines("package cart", "", "func New() {}")
	draft := lines("package cart", "", "func Draft() {}")
	response := analyzeRequest(t, requestBytes(t, root, map[string]*string{"cart.go": &saved, "draft.go": &draft}, nil))
	assertEqual(t, summary(response.Files[0].Declarations), []string{"function New exported 3-3"})
	assertEqual(t, summary(response.Files[1].Declarations), []string{"function Draft exported 3-3"})
}

// @verifies scn.goadapter.ca3b8b88d3ac.unit
func TestReportASyntaxErrorAndAnalyzeTheOtherFiles(t *testing.T) {
	root := writeProject(t, map[string]string{
		"broken.go": "package main\n\nfunc (\n",
		"ok.go":     lines("package main", "", "func Run() {}"),
	})
	response := analyzeRequest(t, requestBytes(t, root, map[string]*string{"broken.go": nil, "missing.go": nil, "ok.go": nil}, nil))
	broken, missing, ok := response.Files[0], response.Files[1], response.Files[2]
	assertEqual(t, []any{broken.Path, broken.Error.Code, broken.Error.Line}, []any{"broken.go", "syntax", 3})
	assertEqual(t, missing.Error, &fileError{Code: "unreadable", Message: "the file does not exist"})
	assertEqual(t, summary(ok.Declarations), []string{"function Run exported 3-3"})
}
