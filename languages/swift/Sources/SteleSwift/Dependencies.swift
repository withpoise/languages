// Dependencies: every import, resolved to a module's folder through the
// nearest Package.swift and the local packages it names. Manifests are
// parsed, never run.

import SwiftParser
import SwiftSyntax

struct Dependency: Equatable {
    let specifier: String
    let kind: String
    let line: Int
    let resolved: String?

    var json: JSON {
        .object([
            JSON.Field("specifier", .string(specifier)),
            JSON.Field("kind", .string(kind)),
            JSON.Field("line", .integer(line)),
            JSON.Field("resolved", resolved.map { .string($0) } ?? .null),
        ])
    }
}

/// Reports every import of a file, resolved through the package manifests.
///
/// @implements req.swiftadapter.63badeab68c4 Resolve imports through Package.swift
func dependencies(_ source: Source, path: String, packages: PackageReader) -> [Dependency] {
    var imports: [(specifier: String, line: Int)] = []
    func collect(_ statements: CodeBlockItemListSyntax) {
        for statement in statements {
            if let node = statement.item.as(ImportDeclSyntax.self) {
                let specifier = node.path.map { identifierName($0.name) }.joined(separator: ".")
                imports.append((specifier, source.startLine(node.path)))
            } else if let block = statement.item.as(IfConfigDeclSyntax.self) {
                for clause in block.clauses {
                    if case .statements(let inner) = clause.elements {
                        collect(inner)
                    }
                }
            }
        }
    }
    collect(source.tree.statements)
    if imports.isEmpty {
        return []
    }
    let modules = packages.modules(for: directory(of: path))
    return imports.map { item in
        let module = item.specifier.split(separator: ".").first.map(String.init) ?? item.specifier
        return Dependency(specifier: item.specifier, kind: "static", line: item.line, resolved: modules[module])
    }.sorted { a, b in
        if a.line != b.line { return a.line < b.line }
        if a.specifier != b.specifier { return Array(a.specifier.utf8).lexicographicallyPrecedes(Array(b.specifier.utf8)) }
        return a.kind < b.kind
    }
}

/// A module a manifest declares: its name, whether it is a test target, and
/// its literal path, if any.
struct ModuleDeclaration: Equatable {
    let name: String
    let isTest: Bool
    let path: String?
}

/// What one manifest declares: its modules and the local packages it names.
struct Manifest: Equatable {
    var modules: [ModuleDeclaration] = []
    var localPackages: [String] = []
}

private let moduleCalls: Set<String> = ["target", "executableTarget", "testTarget", "macro", "systemLibrary"]

/// The string value of a literal without interpolation.
private func literal(_ expression: ExprSyntax) -> String? {
    guard let string = expression.as(StringLiteralExprSyntax.self), string.segments.count <= 1 else {
        return nil
    }
    if string.segments.isEmpty {
        return ""
    }
    return string.segments.first?.as(StringSegmentSyntax.self)?.content.text
}

/// Reads the module declarations and local packages of a manifest's text,
/// wherever their calls appear.
func readManifest(_ text: String) -> Manifest {
    final class Finder: SyntaxVisitor {
        var manifest = Manifest()
        override func visit(_ node: FunctionCallExprSyntax) -> SyntaxVisitorContinueKind {
            guard let member = node.calledExpression.as(MemberAccessExprSyntax.self) else {
                return .visitChildren
            }
            let base = member.base?.trimmedDescription
            let called = member.declName.baseName.text
            func argument(_ label: String) -> String? {
                node.arguments.first { $0.label?.text == label }.flatMap { literal($0.expression) }
            }
            if moduleCalls.contains(called), base == nil || base == "Target", let name = argument("name") {
                manifest.modules.append(ModuleDeclaration(name: name, isTest: called == "testTarget", path: argument("path")))
            } else if called == "package", base == nil || base == "Package.Dependency", let path = argument("path") {
                manifest.localPackages.append(path)
            }
            return .visitChildren
        }
    }
    let finder = Finder(viewMode: .sourceAccurate)
    finder.walk(Parser.parse(source: text))
    return finder.manifest
}

/// Reads each manifest of a request at most once and remembers which it read.
final class PackageReader {
    let root: String
    /// Unsaved manifests of the request, by path, read instead of the disk.
    let overlays: [String: String]
    private var manifests: [String: Manifest?] = [:]
    private var read: Set<String> = []
    private var resolved: [String: [String: String]] = [:]

    init(root: String, overlays: [String: String] = [:]) {
        self.root = root
        self.overlays = overlays
    }

    /// The manifests read, sorted.
    func inputs() -> [String] {
        read.sorted { Array($0.utf8).lexicographicallyPrecedes(Array($1.utf8)) }
    }

    private func manifest(at path: String) -> Manifest? {
        if let cached = manifests[path] {
            return cached
        }
        var result: Manifest?
        if let text = overlays[path] {
            read.insert(path)
            result = readManifest(text)
        } else if case .success(let bytes) = readFile(join(root, path)) {
            read.insert(path)
            result = readManifest(String(decoding: bytes, as: UTF8.self))
        }
        manifests[path] = result
        return result
    }

    /// The folder of the nearest `Package.swift` from a folder up to the
    /// root, without reading it.
    private func nearestPackage(from folder: String) -> String? {
        var current = folder
        while true {
            let manifest = join2(current, "Package.swift")
            if overlays[manifest] != nil || probe(join(root, manifest)) == .file {
                return current
            }
            if current == "." {
                return nil
            }
            current = directory(of: current)
        }
    }

    /// Every module the nearest manifest and its local packages declare, by
    /// name, to its folder; the first declaration of a name wins.
    func modules(for folder: String) -> [String: String] {
        if let cached = resolved[folder] {
            return cached
        }
        var modules: [String: String] = [:]
        if let package = nearestPackage(from: folder), let manifest = manifest(at: join2(package, "Package.swift")) {
            add(manifest, in: package, to: &modules)
            for local in manifest.localPackages {
                guard let localFolder = cleanPath(join2(package, local)),
                      overlays[join2(localFolder, "Package.swift")] != nil || probe(join(root, join2(localFolder, "Package.swift"))) == .file,
                      let localManifest = self.manifest(at: join2(localFolder, "Package.swift"))
                else {
                    continue
                }
                add(localManifest, in: localFolder, to: &modules)
            }
        }
        resolved[folder] = modules
        return modules
    }

    private func add(_ manifest: Manifest, in package: String, to modules: inout [String: String]) {
        for module in manifest.modules where modules[module.name] == nil {
            if let folder = folder(of: module, in: package) {
                modules[module.name] = folder
            }
        }
    }

    /// A module's folder: its literal path, or SwiftPM's default folder for
    /// its kind, when that folder exists inside the root.
    private func folder(of module: ModuleDeclaration, in package: String) -> String? {
        let candidates: [String]
        if let path = module.path {
            candidates = [path]
        } else if module.isTest {
            candidates = ["Tests/\(module.name)"]
        } else {
            candidates = ["Sources", "Source", "src", "srcs"].map { "\($0)/\(module.name)" }
        }
        for candidate in candidates {
            guard let folder = cleanPath(join2(package, candidate)) else {
                continue
            }
            if probe(join(root, folder)) == .directory {
                return folder
            }
        }
        return nil
    }
}

/// Joins two repository paths, where "." is the root.
func join2(_ folder: String, _ path: String) -> String {
    folder == "." ? path : folder + "/" + path
}
