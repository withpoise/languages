// Analyzing a request's files: one result per file, sorted by path, and the
// manifests read as inputs.

import SwiftDiagnostics
import SwiftParser
import SwiftParserDiagnostics
import SwiftSyntax

/// One parsed file: its bytes, the offset at which each line starts, and its
/// syntax tree. Lines end at '\n' only, as the protocol counts them.
struct Source {
    let bytes: [UInt8]
    let lineStarts: [Int]
    let tree: SourceFileSyntax

    init(bytes: [UInt8], text: String) {
        self.bytes = bytes
        var starts = [0]
        for (index, byte) in bytes.enumerated() where byte == UInt8(ascii: "\n") {
            starts.append(index + 1)
        }
        lineStarts = starts
        tree = Parser.parse(source: text)
    }

    /// The 0-based line that holds a byte offset.
    func lineIndex(_ offset: Int) -> Int {
        var low = 0
        var high = lineStarts.count - 1
        while low < high {
            let middle = (low + high + 1) / 2
            if lineStarts[middle] <= offset {
                low = middle
            } else {
                high = middle - 1
            }
        }
        return low
    }

    /// The 1-based line of a node's first token, without its leading trivia.
    func startLine(_ node: some SyntaxProtocol) -> Int {
        lineIndex(node.positionAfterSkippingLeadingTrivia.utf8Offset) + 1
    }

    /// The 1-based line of a node's last token, without its trailing trivia.
    func endLine(_ node: some SyntaxProtocol) -> Int {
        let end = node.endPositionBeforeTrailingTrivia.utf8Offset
        let start = node.positionAfterSkippingLeadingTrivia.utf8Offset
        return lineIndex(max(start, end - 1)) + 1
    }
}

/// A file error: `syntax`, `unreadable`, or `unsupported`.
struct FileError {
    let code: String
    let message: String
    let line: Int?
}

/// Whether a file is a test file: one of its folders is named `Tests` or ends
/// in `Tests`, or its name ends in `Tests.swift`.
///
/// @implements req.swiftadapter.35e13bfb942a Classify test files by their folders and names
func role(of path: String) -> String {
    let segments = path.split(separator: "/")
    if let name = segments.last, name.hasSuffix("Tests.swift") {
        return "test"
    }
    if segments.dropLast().contains(where: { $0.hasSuffix("Tests") }) {
        return "test"
    }
    return "code"
}

/// The extension of a path's last segment, with its dot, or "" without one.
func fileExtension(_ path: String) -> String {
    let name = path.split(separator: "/").last.map(String.init) ?? path
    guard let dot = name.lastIndex(of: ".") else {
        return ""
    }
    return String(name[dot...])
}

/// Answers an analyze request with one result per file, sorted by path in
/// byte order, and the manifests read as inputs.
func analyze(root: String, tags: [String], files: [RequestFile]) -> JSON {
    let sorted = files.sorted { Array($0.path.utf8).lexicographicallyPrecedes(Array($1.path.utf8)) }
    var overlays: [String: String] = [:]
    for file in files where file.path == "Package.swift" || file.path.hasSuffix("/Package.swift") {
        if let content = file.content {
            overlays[file.path] = content
        }
    }
    let packages = PackageReader(root: root, overlays: overlays)
    let results = sorted.map { analyzeFile(root: root, tags: tags, file: $0, packages: packages) }
    // Inputs are the files read besides the requested ones.
    let requested = Set(files.map(\.path))
    return .object([
        JSON.Field("protocolVersion", .integer(protocolVersion)),
        JSON.Field("adapter", adapterIdentity),
        JSON.Field("files", .array(results)),
        JSON.Field("inputs", .array(packages.inputs().filter { !requested.contains($0) }.map { .string($0) })),
    ])
}

private func failed(_ path: String, _ error: FileError) -> JSON {
    var fields = [JSON.Field("code", .string(error.code)), JSON.Field("message", .string(error.message))]
    if let line = error.line {
        fields.append(JSON.Field("line", .integer(line)))
    }
    return .object([JSON.Field("path", .string(path)), JSON.Field("error", .object(fields))])
}

/// Reports one file, or why it cannot be analyzed.
///
/// @implements req.swiftadapter.b9c4c80e97d8 Analyze content instead of the file on disk, and report file errors
func analyzeFile(root: String, tags: [String], file: RequestFile, packages: PackageReader) -> JSON {
    let fileExtension = fileExtension(file.path)
    if fileExtension != ".swift" {
        let message = fileExtension.isEmpty
            ? "the file has no extension, so it belongs to no language of the adapter"
            : "the extension \(fileExtension) belongs to no language of the adapter"
        return failed(file.path, FileError(code: "unsupported", message: message, line: nil))
    }
    let bytes: [UInt8]
    if let content = file.content {
        bytes = Array(content.utf8)
    } else {
        switch readFile(join(root, file.path)) {
        case .success(let read):
            bytes = read
        case .failure(let problem):
            return failed(file.path, FileError(code: "unreadable", message: problem.message, line: nil))
        }
    }
    let text = String(decoding: bytes, as: UTF8.self)
    if Array(text.utf8) != bytes {
        return failed(file.path, FileError(code: "syntax", message: "the file is not valid UTF-8", line: firstInvalidLine(bytes)))
    }
    let source = Source(bytes: bytes, text: text)
    if let problem = syntaxProblem(source) {
        return failed(file.path, problem)
    }
    let role = role(of: file.path)
    let declared = declarations(source)
    let tested = role == "test" ? tests(source) : []
    let found = annotations(source, tags: tags, declarations: declared, tests: tested, role: role)
    let imports = dependencies(source, path: file.path, packages: packages)
    return .object([
        JSON.Field("path", .string(file.path)),
        JSON.Field("language", .string("swift")),
        JSON.Field("role", .string(role)),
        JSON.Field("declarations", .array(declared.map(\.json))),
        JSON.Field("tests", .array(tested.map(\.json))),
        JSON.Field("annotations", .array(found.map(\.json))),
        JSON.Field("dependencies", .array(imports.map(\.json))),
    ])
}

/// The first error the parser reports, at its line.
private func syntaxProblem(_ source: Source) -> FileError? {
    guard source.tree.hasError else {
        return nil
    }
    let errors = ParseDiagnosticsGenerator.diagnostics(for: source.tree)
        .filter { $0.diagMessage.severity == .error }
    guard let first = errors.min(by: { $0.position.utf8Offset < $1.position.utf8Offset }) else {
        return FileError(code: "syntax", message: "the file does not parse", line: nil)
    }
    let offset = min(first.position.utf8Offset, max(source.bytes.count - 1, 0))
    return FileError(code: "syntax", message: first.message, line: source.lineIndex(offset) + 1)
}

/// The line of the first byte that is not part of valid UTF-8.
private func firstInvalidLine(_ bytes: [UInt8]) -> Int {
    var line = 1
    var index = 0
    while index < bytes.count {
        let byte = bytes[index]
        let length: Int
        switch byte {
        case 0x00...0x7F: length = 1
        case 0xC2...0xDF: length = 2
        case 0xE0...0xEF: length = 3
        case 0xF0...0xF4: length = 4
        default: return line
        }
        if index + length > bytes.count {
            return line
        }
        let prefix = Array(bytes[index..<index + length])
        if Array(String(decoding: prefix, as: UTF8.self).utf8) != prefix {
            return line
        }
        if byte == UInt8(ascii: "\n") {
            line += 1
        }
        index += length
    }
    return line
}
