// Tests: Swift Testing suites and tests, and XCTest suites and the methods
// XCTest runs, each with the title path a runner selects it by.

import SwiftSyntax

struct TestEntry: Equatable {
    let kind: String
    let titlePath: [String]
    let line: Int
    let endLine: Int

    var json: JSON {
        .object([
            JSON.Field("kind", .string(kind)),
            JSON.Field("titlePath", .array(titlePath.map { .object([JSON.Field("title", .string($0))]) })),
            JSON.Field("line", .integer(line)),
            JSON.Field("endLine", .integer(endLine)),
        ])
    }
}

private let kindOrder = ["suite": 0, "test": 1, "step": 2]

/// Reports the suites and tests of a test file, sorted by line, then by end
/// line descending, then by kind and title path.
///
/// @implements req.swiftadapter.e4202f2ec293 Report Swift Testing and XCTest tests with their title paths
func tests(_ source: Source) -> [TestEntry] {
    var collector = TestCollector(source: source, xctestSuites: xctestSuites(source.tree))
    _ = collector.items(source.tree.statements, path: [])
    return collector.found.sorted { a, b in
        if a.line != b.line { return a.line < b.line }
        if a.endLine != b.endLine { return a.endLine > b.endLine }
        if a.kind != b.kind { return kindOrder[a.kind, default: 3] < kindOrder[b.kind, default: 3] }
        return a.titlePath.lexicographicallyPrecedes(b.titlePath) {
            Array($0.utf8).lexicographicallyPrecedes(Array($1.utf8))
        }
    }
}

/// Whether a declaration has an attribute with one of the given names, such
/// as `Test` or `Testing.Test`.
func hasAttribute(_ attributes: AttributeListSyntax, named names: Set<String>) -> Bool {
    attributes.contains { element in
        guard let attribute = element.as(AttributeSyntax.self) else {
            return false
        }
        return names.contains(attribute.attributeName.trimmedDescription)
    }
}

private let testAttribute: Set<String> = ["Test", "Testing.Test"]
private let suiteAttribute: Set<String> = ["Suite", "Testing.Suite"]
private let xctestBases: Set<String> = ["XCTestCase", "XCTest.XCTestCase"]

/// A Swift Testing title: the function's name and its argument labels, such
/// as `adds(count:)` or `adds(_:)`.
func swiftTestingTitle(_ function: FunctionDeclSyntax) -> String {
    let labels = function.signature.parameterClause.parameters.map { parameter in
        identifierName(parameter.firstName) + ":"
    }
    return identifierName(function.name) + "(" + labels.joined() + ")"
}

/// The classes of a file that XCTest runs: those that inherit `XCTestCase`,
/// directly or through classes of the same file.
func xctestSuites(_ tree: SourceFileSyntax) -> Set<String> {
    var bases: [String: [String]] = [:]
    final class ClassFinder: SyntaxVisitor {
        var bases: [String: [String]] = [:]
        override func visit(_ node: ClassDeclSyntax) -> SyntaxVisitorContinueKind {
            let inherited = node.inheritanceClause?.inheritedTypes.map { $0.type.trimmedDescription } ?? []
            bases[identifierName(node.name), default: []].append(contentsOf: inherited)
            return .visitChildren
        }
    }
    let finder = ClassFinder(viewMode: .sourceAccurate)
    finder.walk(tree)
    bases = finder.bases
    var suites: Set<String> = []
    var changed = true
    while changed {
        changed = false
        for (name, inherited) in bases where !suites.contains(name) {
            if inherited.contains(where: { xctestBases.contains($0) || suites.contains($0) }) {
                suites.insert(name)
                changed = true
            }
        }
    }
    return suites
}

private struct TestCollector {
    let source: Source
    let xctestSuites: Set<String>
    var found: [TestEntry] = []

    init(source: Source, xctestSuites: Set<String>) {
        self.source = source
        self.xctestSuites = xctestSuites
    }

    mutating func add(_ node: some SyntaxProtocol, kind: String, titlePath: [String]) {
        found.append(TestEntry(kind: kind, titlePath: titlePath, line: source.startLine(node), endLine: source.endLine(node)))
    }

    /// Top-level statements; returns whether any test or suite was found.
    mutating func items(_ statements: CodeBlockItemListSyntax, path: [String]) -> Bool {
        var any = false
        for statement in statements {
            if let decl = statement.item.as(DeclSyntax.self), declaration(decl, path: path, xctest: false) {
                any = true
            }
        }
        return any
    }

    mutating func members(_ list: MemberBlockItemListSyntax, path: [String], xctest: Bool) -> Bool {
        var any = false
        for item in list where declaration(item.decl, path: path, xctest: xctest) {
            any = true
        }
        return any
    }

    /// One declaration; `xctest` says whether its container is a class that
    /// XCTest runs. Returns whether it is, or contains, a test or a suite.
    mutating func declaration(_ decl: DeclSyntax, path: [String], xctest: Bool) -> Bool {
        if let block = decl.as(IfConfigDeclSyntax.self) {
            var any = false
            for clause in block.clauses {
                switch clause.elements {
                case .statements(let statements):
                    any = items(statements, path: path) || any
                case .decls(let decls):
                    any = members(decls, path: path, xctest: xctest) || any
                default:
                    continue
                }
            }
            return any
        }
        if let function = decl.as(FunctionDeclSyntax.self) {
            return testFunction(function, path: path, xctest: xctest)
        }
        if let node = decl.as(ClassDeclSyntax.self) {
            let name = identifierName(node.name)
            return container(
                node, titles: [name], attributes: node.attributes, members: node.memberBlock.members, path: path,
                xctest: xctestSuites.contains(name), alwaysSuite: xctestSuites.contains(name)
            )
        }
        if let node = decl.as(StructDeclSyntax.self) {
            return container(node, titles: [identifierName(node.name)], attributes: node.attributes, members: node.memberBlock.members, path: path)
        }
        if let node = decl.as(ActorDeclSyntax.self) {
            return container(node, titles: [identifierName(node.name)], attributes: node.attributes, members: node.memberBlock.members, path: path)
        }
        if let node = decl.as(EnumDeclSyntax.self) {
            return container(node, titles: [identifierName(node.name)], attributes: node.attributes, members: node.memberBlock.members, path: path)
        }
        if let node = decl.as(ExtensionDeclSyntax.self) {
            let name = typeName(node.extendedType)
            let titles = name.split(separator: ".").map(String.init)
            let extendsSuite = titles.last.map { xctestSuites.contains($0) } ?? false
            return container(
                node, titles: titles, attributes: node.attributes, members: node.memberBlock.members, path: path,
                xctest: extendsSuite
            )
        }
        return false
    }

    /// A type or extension is a suite when it has `@Suite`, is a class XCTest
    /// runs, or contains a test or a suite.
    mutating func container(
        _ node: some SyntaxProtocol, titles: [String], attributes: AttributeListSyntax, members list: MemberBlockItemListSyntax,
        path: [String], xctest: Bool = false, alwaysSuite: Bool = false
    ) -> Bool {
        let inner = path + titles
        let contains = members(list, path: inner, xctest: xctest)
        if contains || alwaysSuite || hasAttribute(attributes, named: suiteAttribute) {
            add(node, kind: "suite", titlePath: inner)
            return true
        }
        return false
    }

    /// A Swift Testing `@Test` function anywhere, or a method XCTest runs:
    /// an instance method of a suite class named `test…`, without parameters,
    /// and neither private nor fileprivate.
    mutating func testFunction(_ function: FunctionDeclSyntax, path: [String], xctest: Bool) -> Bool {
        if hasAttribute(function.attributes, named: testAttribute) {
            add(function, kind: "test", titlePath: path + [swiftTestingTitle(function)])
            return true
        }
        guard xctest else {
            return false
        }
        let name = identifierName(function.name)
        let isStatic = function.modifiers.contains {
            $0.name.tokenKind == .keyword(.static) || $0.name.tokenKind == .keyword(.class)
        }
        let access = accessLevel(function.modifiers)
        guard name.hasPrefix("test"), function.signature.parameterClause.parameters.isEmpty, !isStatic,
              access != .private, access != .fileprivate
        else {
            return false
        }
        add(function, kind: "test", titlePath: path + [name])
        return true
    }
}
