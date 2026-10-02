// The protocol exchange: one request's bytes in, the response's bytes and the
// exit code out, so the JSON contract is the adapter's only interface.

/// The adapter's name in every response.
public let adapterName = "stele-swift"
/// The adapter's version, the version of its package.json.
public let adapterVersion = "0.1.0"
/// The one protocol version the adapter speaks.
public let protocolVersion = 1

/// A refused request: its error code and message.
struct Refusal: Error {
    let code: String
    let message: String

    static func invalid(_ message: String) -> Refusal {
        Refusal(code: "invalid-request", message: message)
    }
}

/// One file of an analyze request; `content`, when set, replaces the file on
/// disk.
struct RequestFile {
    let path: String
    let content: String?
}

struct Request {
    enum Operation {
        case describe
        case analyze(root: String, tags: [String], files: [RequestFile])
    }

    let operation: Operation
}

/// Answers one protocol request: the response and exit code 0, or an error
/// response and exit code 2 when the request is refused.
///
/// @implements req.swiftadapter.2d2cfc9bf84a Refuse invalid requests before reading files, and answer deterministically
public func answer(_ input: [UInt8]) -> (output: [UInt8], exitCode: Int32) {
    let request: Request
    do {
        request = try parseRequest(input)
    } catch {
        let response = JSON.object([
            JSON.Field("protocolVersions", .array([.integer(protocolVersion)])),
            JSON.Field("error", .object([JSON.Field("code", .string(error.code)), JSON.Field("message", .string(error.message))])),
        ])
        return (response.encoded(), 2)
    }
    switch request.operation {
    case .describe:
        return (describe().encoded(), 0)
    case .analyze(let root, let tags, let files):
        return (analyze(root: root, tags: tags, files: files).encoded(), 0)
    }
}

var adapterIdentity: JSON {
    .object([JSON.Field("name", .string(adapterName)), JSON.Field("version", .string(adapterVersion))])
}

/// The adapter's description: the language swift with .swift files.
///
/// @implements req.swiftadapter.35e13bfb942a Describe Swift
func describe() -> JSON {
    .object([
        JSON.Field("protocolVersion", .integer(protocolVersion)),
        JSON.Field("adapter", adapterIdentity),
        JSON.Field("protocolVersions", .array([.integer(protocolVersion)])),
        JSON.Field("languages", .array([
            .object([JSON.Field("id", .string("swift")), JSON.Field("extensions", .array([.string(".swift")]))]),
        ])),
    ])
}

/// One JSON object being read; `rest` reports the fields no read asked for.
private struct ObjectReader {
    let fields: [JSON.Field]
    let place: String
    var seen: Set<String> = []

    init(_ value: JSON, place: String) throws(Refusal) {
        guard case .object(let fields) = value else {
            throw Refusal.invalid("\(place.isEmpty ? "the request" : place) must be an object")
        }
        self.fields = fields
        self.place = place
    }

    func at(_ name: String) -> String {
        place.isEmpty ? name : "\(place).\(name)"
    }

    mutating func get(_ name: String, required: Bool = true) throws(Refusal) -> JSON? {
        seen.insert(name)
        guard let field = fields.first(where: { $0.key == name }) else {
            if required {
                throw Refusal.invalid("\(at(name)) is required")
            }
            return nil
        }
        return field.value
    }

    mutating func text(_ name: String) throws(Refusal) -> String {
        guard case .string(let text) = try get(name) else {
            throw Refusal.invalid("\(at(name)) must be a string")
        }
        return text
    }

    mutating func list(_ name: String) throws(Refusal) -> [JSON] {
        guard case .array(let items) = try get(name) else {
            throw Refusal.invalid("\(at(name)) must be an array")
        }
        return items
    }

    func rest() throws(Refusal) {
        for name in fields.map(\.key).sorted() where !seen.contains(name) {
            throw Refusal.invalid("\(at(name)) is not a field of the protocol")
        }
    }
}

/// Reads a request strictly, in the protocol's order: one JSON value, its
/// version, its operation, then every other field, all before any file is
/// read.
func parseRequest(_ input: [UInt8]) throws(Refusal) -> Request {
    let value: JSON
    do {
        value = try parseJSON(input)
    } catch {
        throw Refusal.invalid("not JSON: \(error.message)")
    }
    var document = try ObjectReader(value, place: "")
    guard case .integer(let version) = try document.get("protocolVersion") else {
        throw Refusal.invalid("protocolVersion must be an integer")
    }
    if version != protocolVersion {
        throw Refusal(code: "unsupported-version", message: "protocol version \(version) is not supported")
    }
    let operation = try document.text("operation")
    let request: Request
    switch operation {
    case "describe":
        request = Request(operation: .describe)
    case "analyze":
        request = try readAnalyze(&document)
    default:
        throw Refusal(code: "unsupported-operation", message: "operation \"\(operation)\" is not supported")
    }
    try document.rest()
    return request
}

private func readAnalyze(_ document: inout ObjectReader) throws(Refusal) -> Request {
    let root = try document.text("root")
    if !root.hasPrefix("/") {
        throw Refusal.invalid("root \"\(root)\" must be an absolute path")
    }
    var tags: [String] = []
    for (index, item) in try document.list("tags").enumerated() {
        guard case .string(let tag) = item, isTag(tag) else {
            throw Refusal.invalid("tags[\(index)] must be lowercase letters and '-'")
        }
        if let previous = tags.last, !(previous < tag) {
            throw Refusal.invalid("tags must be sorted and unique; \"\(tag)\" follows \"\(previous)\"")
        }
        tags.append(tag)
    }
    let items = try document.list("files")
    if items.isEmpty {
        throw Refusal.invalid("files must list at least one file")
    }
    var files: [RequestFile] = []
    var seen: Set<String> = []
    for (index, item) in items.enumerated() {
        var value = try ObjectReader(item, place: "files[\(index)]")
        let path = try value.text("path")
        if !isCleanRelative(path) {
            throw Refusal.invalid("\(value.at("path")) \"\(path)\" must be a clean relative path")
        }
        var content: String?
        if let field = try value.get("content", required: false) {
            guard case .string(let text) = field else {
                throw Refusal.invalid("\(value.at("content")) must be a string")
            }
            content = text
        }
        try value.rest()
        if !seen.insert(path).inserted {
            throw Refusal.invalid("files[\(index)].path \"\(path)\" is listed twice")
        }
        files.append(RequestFile(path: path, content: content))
    }
    return Request(operation: .analyze(root: root, tags: tags, files: files))
}

/// Whether a tag is lowercase letters and '-', starting with a letter.
func isTag(_ tag: String) -> Bool {
    guard let first = tag.utf8.first, first >= UInt8(ascii: "a"), first <= UInt8(ascii: "z") else {
        return false
    }
    return tag.utf8.allSatisfy { ($0 >= UInt8(ascii: "a") && $0 <= UInt8(ascii: "z")) || $0 == UInt8(ascii: "-") }
}

/// Whether a path is relative to the root, uses '/', is clean, and never
/// leaves the root.
func isCleanRelative(_ path: String) -> Bool {
    if path.isEmpty || path.hasPrefix("/") || path.contains("\\") {
        return false
    }
    return path.split(separator: "/", omittingEmptySubsequences: false).allSatisfy { segment in
        !segment.isEmpty && segment != "." && segment != ".."
    }
}
