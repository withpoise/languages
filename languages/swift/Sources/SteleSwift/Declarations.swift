// Declarations: the named elements of a Swift file that could carry an
// @implements anchor.

import SwiftSyntax

struct Declaration: Equatable {
    let kind: String
    let name: String
    let exported: Bool
    let line: Int
    let endLine: Int

    var json: JSON {
        .object([
            JSON.Field("kind", .string(kind)),
            JSON.Field("name", .string(name)),
            JSON.Field("exported", .bool(exported)),
            JSON.Field("line", .integer(line)),
            JSON.Field("endLine", .integer(endLine)),
        ])
    }
}

/// A Swift access level, from the most to the least visible.
enum Access {
    case open, `public`, package, `internal`, `fileprivate`, `private`

    var isPublic: Bool {
        self == .open || self == .public
    }
}

/// The access level a declaration's modifiers give it, or nil when they name
/// none. A modifier with a detail, such as `private(set)`, sets only the
/// setter's access.
func accessLevel(_ modifiers: DeclModifierListSyntax) -> Access? {
    for modifier in modifiers where modifier.detail == nil {
        switch modifier.name.tokenKind {
        case .keyword(.open): return .open
        case .keyword(.public): return .public
        case .keyword(.package): return .package
        case .keyword(.internal): return .internal
        case .keyword(.fileprivate): return .fileprivate
        case .keyword(.private): return .private
        default: continue
        }
    }
    return nil
}

/// An identifier's name without the backticks that escape a keyword.
func identifierName(_ token: TokenSyntax) -> String {
    let text = token.text
    if text.count >= 2, text.hasPrefix("`"), text.hasSuffix("`") {
        return String(text.dropFirst().dropLast())
    }
    return text
}

/// The name of an extended type as written, without generic arguments, such
/// as `Shop.Checkout` for `extension Shop.Checkout<Item>`.
func typeName(_ type: TypeSyntax) -> String {
    if let identifier = type.as(IdentifierTypeSyntax.self) {
        return identifierName(identifier.name)
    }
    if let member = type.as(MemberTypeSyntax.self) {
        return typeName(member.baseType) + "." + identifierName(member.name)
    }
    if let attributed = type.as(AttributedTypeSyntax.self) {
        return typeName(attributed.baseType)
    }
    return type.trimmedDescription
}

/// Where a declaration is: the names of its containers, whether every
/// enclosing type is public, and the access its extension or protocol gives
/// members that name none.
struct Scope {
    var names: [String] = []
    var enclosingPublic = true
    var memberAccess: Access?

    var isMember: Bool {
        !names.isEmpty
    }

    func qualified(_ name: String) -> String {
        (names + [name]).joined(separator: ".")
    }
}

/// Reports the declarations of a file, sorted by line, then by end line
/// descending, then by name and kind.
///
/// @implements req.swiftadapter.048e3c66d35c Report Swift declarations
func declarations(_ source: Source) -> [Declaration] {
    var collector = DeclarationCollector(source: source)
    collector.items(source.tree.statements, scope: Scope())
    return collector.found.sorted { a, b in
        if a.line != b.line { return a.line < b.line }
        if a.endLine != b.endLine { return a.endLine > b.endLine }
        if a.name != b.name { return Array(a.name.utf8).lexicographicallyPrecedes(Array(b.name.utf8)) }
        return Array(a.kind.utf8).lexicographicallyPrecedes(Array(b.kind.utf8))
    }
}

private struct DeclarationCollector {
    let source: Source
    var found: [Declaration] = []

    init(source: Source) {
        self.source = source
    }

    /// Top-level statements: declarations, and the clauses of `#if` blocks.
    mutating func items(_ statements: CodeBlockItemListSyntax, scope: Scope) {
        for statement in statements {
            if let decl = statement.item.as(DeclSyntax.self) {
                declaration(decl, scope: scope)
            }
        }
    }

    mutating func members(_ list: MemberBlockItemListSyntax, scope: Scope) {
        for item in list {
            declaration(item.decl, scope: scope)
        }
    }

    mutating func ifConfig(_ block: IfConfigDeclSyntax, scope: Scope) {
        for clause in block.clauses {
            switch clause.elements {
            case .statements(let statements):
                items(statements, scope: scope)
            case .decls(let decls):
                members(decls, scope: scope)
            default:
                continue
            }
        }
    }

    /// Whether a member is exported: its own access, or its extension's or
    /// protocol's, is public, and so is every enclosing type.
    func exported(_ modifiers: DeclModifierListSyntax, scope: Scope) -> Bool {
        let access = accessLevel(modifiers) ?? scope.memberAccess ?? .internal
        return access.isPublic && scope.enclosingPublic
    }

    mutating func add(_ decl: some SyntaxProtocol, kind: String, name: String, exported: Bool) {
        found.append(Declaration(
            kind: kind, name: name, exported: exported,
            line: source.startLine(decl), endLine: source.endLine(decl)
        ))
    }

    /// A type: itself, then its members inside it.
    mutating func type(
        _ decl: some DeclSyntaxProtocol, kind: String, name: TokenSyntax, modifiers: DeclModifierListSyntax,
        members list: MemberBlockItemListSyntax, scope: Scope, isProtocol: Bool = false
    ) {
        let own = identifierName(name)
        let isExported = exported(modifiers, scope: scope)
        add(decl, kind: kind, name: scope.qualified(own), exported: isExported)
        var inner = Scope(names: scope.names + [own], enclosingPublic: isExported, memberAccess: nil)
        if isProtocol {
            // A protocol's requirements have the protocol's access.
            inner.memberAccess = accessLevel(modifiers) ?? scope.memberAccess ?? .internal
        }
        members(list, scope: inner)
    }

    mutating func declaration(_ decl: DeclSyntax, scope: Scope) {
        if let block = decl.as(IfConfigDeclSyntax.self) {
            ifConfig(block, scope: scope)
        } else if let node = decl.as(ClassDeclSyntax.self) {
            type(node, kind: "class", name: node.name, modifiers: node.modifiers, members: node.memberBlock.members, scope: scope)
        } else if let node = decl.as(ActorDeclSyntax.self) {
            type(node, kind: "class", name: node.name, modifiers: node.modifiers, members: node.memberBlock.members, scope: scope)
        } else if let node = decl.as(StructDeclSyntax.self) {
            type(node, kind: "type", name: node.name, modifiers: node.modifiers, members: node.memberBlock.members, scope: scope)
        } else if let node = decl.as(EnumDeclSyntax.self) {
            type(node, kind: "enum", name: node.name, modifiers: node.modifiers, members: node.memberBlock.members, scope: scope)
        } else if let node = decl.as(ProtocolDeclSyntax.self) {
            type(
                node, kind: "interface", name: node.name, modifiers: node.modifiers,
                members: node.memberBlock.members, scope: scope, isProtocol: true
            )
        } else if let node = decl.as(TypeAliasDeclSyntax.self) {
            add(node, kind: "type", name: scope.qualified(identifierName(node.name)), exported: exported(node.modifiers, scope: scope))
        } else if let node = decl.as(ExtensionDeclSyntax.self) {
            extensionDeclaration(node, scope: scope)
        } else if let node = decl.as(FunctionDeclSyntax.self) {
            add(
                node, kind: scope.isMember ? "method" : "function", name: scope.qualified(identifierName(node.name)),
                exported: exported(node.modifiers, scope: scope)
            )
        } else if let node = decl.as(InitializerDeclSyntax.self), scope.isMember {
            add(node, kind: "method", name: scope.qualified("init"), exported: exported(node.modifiers, scope: scope))
        } else if let node = decl.as(SubscriptDeclSyntax.self), scope.isMember {
            add(node, kind: "method", name: scope.qualified("subscript"), exported: exported(node.modifiers, scope: scope))
        } else if let node = decl.as(VariableDeclSyntax.self) {
            variable(node, scope: scope)
        }
    }

    /// An extension is a namespace named after the type it extends; its
    /// members are named after that type and take its access when they name
    /// none. It is exported when it is public or has an exported member.
    mutating func extensionDeclaration(_ node: ExtensionDeclSyntax, scope: Scope) {
        let name = typeName(node.extendedType)
        let index = found.count
        add(node, kind: "namespace", name: scope.qualified(name), exported: false)
        let inner = Scope(
            names: scope.names + name.split(separator: ".").map(String.init),
            enclosingPublic: scope.enclosingPublic,
            memberAccess: accessLevel(node.modifiers)
        )
        members(node.memberBlock.members, scope: inner)
        let marked = accessLevel(node.modifiers)?.isPublic ?? false
        if marked || found[(index + 1)...].contains(where: \.exported) {
            let own = found[index]
            found[index] = Declaration(kind: own.kind, name: own.name, exported: true, line: own.line, endLine: own.endLine)
        }
    }

    /// Each name a `let` or `var` binds, other than through a tuple pattern.
    mutating func variable(_ node: VariableDeclSyntax, scope: Scope) {
        let kind: String
        if scope.isMember {
            kind = "property"
        } else {
            kind = node.bindingSpecifier.tokenKind == .keyword(.let) ? "constant" : "variable"
        }
        let isExported = exported(node.modifiers, scope: scope)
        for binding in node.bindings {
            guard let pattern = binding.pattern.as(IdentifierPatternSyntax.self) else {
                continue
            }
            add(node, kind: kind, name: scope.qualified(identifierName(pattern.identifier)), exported: isExported)
        }
    }
}
