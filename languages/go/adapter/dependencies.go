package adapter

import (
	"cmp"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

type dependency struct {
	Specifier string  `json:"specifier"`
	Kind      string  `json:"kind"`
	Line      int     `json:"line"`
	Resolved  *string `json:"resolved"`
}

// dependencies reports every import of a file as a static dependency,
// resolved through the module path of the root go.mod.
//
// @implements req.goadapter.37ed7a898b9a Resolve imports through the root go.mod
func dependencies(src *source, module *moduleReader) []dependency {
	found := []dependency{}
	for _, spec := range src.file.Imports {
		specifier, err := strconv.Unquote(spec.Path.Value)
		if err != nil {
			continue
		}
		found = append(found, dependency{
			Specifier: specifier,
			Kind:      "static",
			Line:      src.line(spec.Path.Pos()),
			Resolved:  module.resolve(specifier),
		})
	}
	slices.SortStableFunc(found, func(a, b dependency) int {
		return cmp.Or(cmp.Compare(a.Line, b.Line), cmp.Compare(a.Specifier, b.Specifier), cmp.Compare(a.Kind, b.Kind))
	})
	return found
}

// moduleReader reads the root go.mod at most once per request, the first time
// an import is resolved.
type moduleReader struct {
	root   string
	read   bool
	exists bool
	path   string
}

func (module *moduleReader) load() {
	if module.read {
		return
	}
	module.read = true
	content, err := os.ReadFile(filepath.Join(module.root, "go.mod"))
	if err != nil {
		return
	}
	module.exists = true
	module.path = modulePath(string(content))
}

// inputs is the go.mod when it was read.
func (module *moduleReader) inputs() []string {
	if module.exists {
		return []string{"go.mod"}
	}
	return []string{}
}

// resolve is the repository directory an import names: "." for the module
// path, the matching directory below it when that directory exists on disk,
// and nil otherwise.
func (module *moduleReader) resolve(specifier string) *string {
	module.load()
	if module.path == "" {
		return nil
	}
	if specifier == module.path {
		root := "."
		return &root
	}
	relative, below := strings.CutPrefix(specifier, module.path+"/")
	if !below || !cleanRelative(relative) || path.IsAbs(relative) {
		return nil
	}
	if info, err := os.Stat(filepath.Join(module.root, filepath.FromSlash(relative))); err != nil || !info.IsDir() {
		return nil
	}
	return &relative
}

// modulePath reads the module directive of a go.mod: a bare, double-quoted,
// or back-quoted path, on the directive's line or in its parenthesized block,
// with comments ignored. It is "" when there is none.
func modulePath(content string) string {
	inBlock := false
	for _, line := range strings.Split(content, "\n") {
		if comment := strings.Index(line, "//"); comment >= 0 && !strings.ContainsAny(line[:comment], "\"`") {
			line = line[:comment]
		}
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		if inBlock {
			if fields[0] == ")" {
				inBlock = false
				continue
			}
			return unquotePath(fields[0])
		}
		if fields[0] != "module" || len(fields) < 2 {
			continue
		}
		if fields[1] == "(" {
			inBlock = true
			continue
		}
		return unquotePath(fields[1])
	}
	return ""
}

func unquotePath(field string) string {
	if strings.HasPrefix(field, `"`) || strings.HasPrefix(field, "`") {
		if unquoted, err := strconv.Unquote(field); err == nil {
			return unquoted
		}
		return ""
	}
	return field
}
