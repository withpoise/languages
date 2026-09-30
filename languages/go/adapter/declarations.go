package adapter

import (
	"cmp"
	"go/ast"
	"go/token"
	"slices"
)

type declaration struct {
	Kind     string `json:"kind"`
	Name     string `json:"name"`
	Exported bool   `json:"exported"`
	Line     int    `json:"line"`
	EndLine  int    `json:"endLine"`
}

// declarations reports every top-level function, method, type, variable, and
// constant of a file, one per name, never `_`, in the protocol's order.
//
// @implements req.goadapter.dc63a8adfea6 Report declarations as the protocol's Go notes define them
func declarations(src *source) []declaration {
	found := []declaration{}
	add := func(kind, name, own string, start, end token.Pos) {
		if own == "_" {
			return
		}
		found = append(found, declaration{
			Kind: kind, Name: name, Exported: token.IsExported(own), Line: src.line(start), EndLine: src.line(end),
		})
	}
	for _, decl := range src.file.Decls {
		switch typed := decl.(type) {
		case *ast.FuncDecl:
			name := typed.Name.Name
			if typed.Recv == nil {
				add("function", name, name, typed.Pos(), typed.End())
			} else if receiver := receiverBase(typed.Recv); receiver != "" {
				add("method", receiver+"."+name, name, typed.Pos(), typed.End())
			}
		case *ast.GenDecl:
			// A specification inside a parenthesized group starts at its name;
			// a single one starts at its keyword.
			grouped := typed.Lparen.IsValid()
			for _, spec := range typed.Specs {
				switch typedSpec := spec.(type) {
				case *ast.TypeSpec:
					kind := "type"
					if _, isInterface := typedSpec.Type.(*ast.InterfaceType); isInterface {
						kind = "interface"
					}
					start, end := typed.Pos(), typed.End()
					if grouped {
						start, end = typedSpec.Name.Pos(), typedSpec.End()
					}
					add(kind, typedSpec.Name.Name, typedSpec.Name.Name, start, end)
				case *ast.ValueSpec:
					kind := "variable"
					if typed.Tok == token.CONST {
						kind = "constant"
					}
					for _, name := range typedSpec.Names {
						start, end := typed.Pos(), typed.End()
						if grouped {
							start, end = name.Pos(), typedSpec.End()
						}
						add(kind, name.Name, name.Name, start, end)
					}
				}
			}
		}
	}
	slices.SortStableFunc(found, func(a, b declaration) int {
		return cmp.Or(cmp.Compare(a.Line, b.Line), cmp.Compare(b.EndLine, a.EndLine), cmp.Compare(a.Name, b.Name),
			cmp.Compare(a.Kind, b.Kind))
	})
	return found
}

// receiverBase is the name of a method receiver's base type, without pointer,
// parentheses, or type parameters, or "" when it names no type.
func receiverBase(receiver *ast.FieldList) string {
	if receiver == nil || len(receiver.List) == 0 {
		return ""
	}
	expression := receiver.List[0].Type
	for {
		switch typed := expression.(type) {
		case *ast.StarExpr:
			expression = typed.X
		case *ast.ParenExpr:
			expression = typed.X
		case *ast.IndexExpr:
			expression = typed.X
		case *ast.IndexListExpr:
			expression = typed.X
		case *ast.Ident:
			return typed.Name
		default:
			return ""
		}
	}
}
