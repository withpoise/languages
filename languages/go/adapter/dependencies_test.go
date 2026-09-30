package adapter

import (
	"strconv"
	"testing"
)

func resolutions(dependencies []dependency) []string {
	texts := []string{}
	for _, entry := range dependencies {
		resolved := "nothing"
		if entry.Resolved != nil {
			resolved = *entry.Resolved
		}
		texts = append(texts, entry.Specifier+" "+entry.Kind+" "+strconv.Itoa(entry.Line)+" -> "+resolved)
	}
	return texts
}

// @verifies scn.goadapter.08648fbadd04.unit
func TestResolveModulePathImportsToDirectoriesInsideTheRoot(t *testing.T) {
	root := writeProject(t, map[string]string{
		"go.mod":                  lines(`module "example.com/shop" // the shop`, "", "go 1.24"),
		"cart/cart.go":            lines("package cart"),
		"internal/store/store.go": lines("package store"),
		"internal/file.go":        lines("package internal"),
		"api/handler.go": lines(
			"package api",
			"",
			"import (",
			`	"fmt"`,
			"",
			`	"example.com/shop"`,
			`	"example.com/shop/cart"`,
			`	store "example.com/shop/internal/store"`,
			`	_ "example.com/shop/internal/missing"`,
			`	"example.com/shop/internal/file.go"`,
			`	"example.com/shopping/other"`,
			")",
		),
	})
	response := analyzeRequest(t, requestBytes(t, root, map[string]*string{"api/handler.go": nil}, nil))
	assertEqual(t, resolutions(response.Files[0].Dependencies), []string{
		"fmt static 4 -> nothing",
		"example.com/shop static 6 -> .",
		"example.com/shop/cart static 7 -> cart",
		"example.com/shop/internal/store static 8 -> internal/store",
		"example.com/shop/internal/missing static 9 -> nothing",
		"example.com/shop/internal/file.go static 10 -> nothing",
		"example.com/shopping/other static 11 -> nothing",
	})
	assertEqual(t, response.Inputs, []string{"go.mod"})
}

// @verifies scn.goadapter.e5c32d0fc039.unit
func TestResolveNothingAndReadNothingWithoutAGoModOrAnImport(t *testing.T) {
	root := writeProject(t, map[string]string{
		"store/store.go": lines("package store"),
		"cart/cart.go":   lines("package cart", "", `import "example.com/shop/store"`),
	})
	response := analyzeRequest(t, requestBytes(t, root, map[string]*string{"cart/cart.go": nil}, nil))
	assertEqual(t, resolutions(response.Files[0].Dependencies), []string{"example.com/shop/store static 3 -> nothing"})
	assertEqual(t, response.Inputs, []string{})

	root = writeProject(t, map[string]string{
		"go.mod":       lines("module example.com/shop"),
		"cart/cart.go": lines("package cart", "", "func New() {}"),
	})
	response = analyzeRequest(t, requestBytes(t, root, map[string]*string{"cart/cart.go": nil}, nil))
	assertEqual(t, response.Files[0].Dependencies, []dependency{})
	assertEqual(t, response.Inputs, []string{})
}

func TestReadTheModuleDirective(t *testing.T) {
	for content, want := range map[string]string{
		"module example.com/shop\n":                    "example.com/shop",
		"// comment\nmodule   example.com/shop // x\n": "example.com/shop",
		"module \"example.com/shop\"\n":                "example.com/shop",
		"module `example.com/shop`\n":                  "example.com/shop",
		"module (\n\texample.com/shop\n)\n":            "example.com/shop",
		"module\ngo 1.24\n":                            "",
		"go 1.24\n":                                    "",
		"// module example.com/commented\n":            "",
	} {
		if got := modulePath(content); got != want {
			t.Errorf("%q: got %q, want %q", content, got, want)
		}
	}
}
