// Files through the C library, so the adapter needs no Foundation.

#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#elseif canImport(Musl)
import Musl
#endif

// File types from `st_mode`, the same on every POSIX system; the C
// library's macros import with different integer types per platform.
private let fileTypeMask: UInt32 = 0o170000
private let directoryType: UInt32 = 0o040000
private let regularType: UInt32 = 0o100000

private func fileType(_ status: stat) -> UInt32 {
    UInt32(status.st_mode) & fileTypeMask
}

/// Why a file could not be read.
enum ReadProblem: Error, Equatable {
    case missing
    case directory
    case failed(String)

    var message: String {
        switch self {
        case .missing: "the file does not exist"
        case .directory: "the path is a directory, not a file"
        case .failed(let reason): "the file cannot be read: \(reason)"
        }
    }
}

/// Reads a whole regular file.
func readFile(_ path: String) -> Result<[UInt8], ReadProblem> {
    let descriptor = open(path, O_RDONLY)
    if descriptor < 0 {
        let code = errno
        return .failure(code == ENOENT || code == ENOTDIR ? .missing : .failed(describeErrno(code)))
    }
    defer { close(descriptor) }
    var status = stat()
    if fstat(descriptor, &status) != 0 {
        return .failure(.failed(describeErrno(errno)))
    }
    if fileType(status) == directoryType {
        return .failure(.directory)
    }
    var content: [UInt8] = []
    var buffer = [UInt8](repeating: 0, count: 65536)
    while true {
        let count = buffer.withUnsafeMutableBytes { read(descriptor, $0.baseAddress, $0.count) }
        if count < 0 {
            if errno == EINTR {
                continue
            }
            return .failure(.failed(describeErrno(errno)))
        }
        if count == 0 {
            return .success(content)
        }
        content.append(contentsOf: buffer[0..<count])
    }
}

/// What exists at a path, without reading it.
enum Entry {
    case none, file, directory
}

func probe(_ path: String) -> Entry {
    var status = stat()
    if stat(path, &status) != 0 {
        return .none
    }
    switch fileType(status) {
    case directoryType: return .directory
    case regularType: return .file
    default: return .none
    }
}

/// Reads all of standard input.
public func readStandardInput() -> [UInt8] {
    var content: [UInt8] = []
    var buffer = [UInt8](repeating: 0, count: 65536)
    while true {
        let count = buffer.withUnsafeMutableBytes { read(0, $0.baseAddress, $0.count) }
        if count < 0, errno == EINTR {
            continue
        }
        if count <= 0 {
            return content
        }
        content.append(contentsOf: buffer[0..<count])
    }
}

/// Writes all bytes to standard output.
public func writeStandardOutput(_ bytes: [UInt8]) {
    var written = 0
    while written < bytes.count {
        let count = bytes[written...].withUnsafeBytes { write(1, $0.baseAddress, $0.count) }
        if count < 0 {
            if errno == EINTR {
                continue
            }
            return
        }
        written += count
    }
}

/// Ends the process with an exit code.
public func exitProcess(_ code: Int32) -> Never {
    exit(code)
}

private func describeErrno(_ code: Int32) -> String {
    guard let text = strerror(code) else {
        return "error \(code)"
    }
    return String(cString: text)
}

/// Joins a root and a repository path.
func join(_ root: String, _ path: String) -> String {
    if path == "." {
        return root
    }
    return root.hasSuffix("/") ? root + path : root + "/" + path
}

/// The clean form of a repository path, or nil when it leaves the root.
func cleanPath(_ path: String) -> String? {
    var segments: [Substring] = []
    for segment in path.split(separator: "/", omittingEmptySubsequences: true) {
        switch segment {
        case ".":
            continue
        case "..":
            if segments.isEmpty {
                return nil
            }
            segments.removeLast()
        default:
            segments.append(segment)
        }
    }
    return segments.isEmpty ? "." : segments.joined(separator: "/")
}

/// The folder of a repository path: "." for a file at the root.
func directory(of path: String) -> String {
    guard let slash = path.lastIndex(of: "/") else {
        return "."
    }
    return String(path[..<slash])
}
