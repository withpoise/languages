// Annotations: requested tags found in comments, read from the syntax tree's
// trivia so that no literal can ever open a comment.

import SwiftSyntax

struct Annotation: Equatable {
    enum Binding: Equatable {
        case declaration(Int)
        case test(Int)
    }

    let tag: String
    let text: String
    let line: Int
    let column: Int
    let binding: Binding?

    var json: JSON {
        let bound: JSON = switch binding {
        case .declaration(let index): .object([JSON.Field("declaration", .integer(index))])
        case .test(let index): .object([JSON.Field("test", .integer(index))])
        case nil: .null
        }
        return .object([
            JSON.Field("tag", .string(tag)),
            JSON.Field("text", .string(text)),
            JSON.Field("line", .integer(line)),
            JSON.Field("column", .integer(column)),
            JSON.Field("binding", bound),
        ])
    }
}

/// How many blank lines may come between an annotation and the line it binds
/// to.
let blankLinesAllowed = 6

private enum LineClass {
    case blank, comment, code
}

/// The byte range of a comment's content, without its delimiters.
private struct CommentSpan {
    let start: Int
    let end: Int
}

private func isSpace(_ byte: UInt8) -> Bool {
    byte == 0x20 || byte == 0x09 || byte == 0x0A || byte == 0x0B || byte == 0x0C || byte == 0x0D
}

/// The comments of a file, from every token's trivia, and a mask of the
/// bytes they cover.
private func commentSpans(_ source: Source) -> ([CommentSpan], [Bool]) {
    var spans: [CommentSpan] = []
    var covered = [Bool](repeating: false, count: source.bytes.count)
    func scan(_ trivia: Trivia, from start: Int) {
        var offset = start
        for piece in trivia {
            let length = piece.sourceLength.utf8Length
            switch piece {
            case .lineComment, .docLineComment:
                spans.append(CommentSpan(start: offset + 2, end: offset + length))
            case .blockComment, .docBlockComment:
                spans.append(CommentSpan(start: offset + 2, end: max(offset + 2, offset + length - 2)))
            default:
                offset += length
                continue
            }
            for index in offset..<min(offset + length, covered.count) {
                covered[index] = true
            }
            offset += length
        }
    }
    for token in source.tree.tokens(viewMode: .sourceAccurate) {
        scan(token.leadingTrivia, from: token.position.utf8Offset)
        scan(token.trailingTrivia, from: token.endPositionBeforeTrailingTrivia.utf8Offset)
    }
    return (spans, covered)
}

/// Marks each line blank, comment-only, or code.
private func classify(_ source: Source, covered: [Bool]) -> [LineClass] {
    source.lineStarts.indices.map { index in
        let start = source.lineStarts[index]
        let end = index + 1 < source.lineStarts.count ? source.lineStarts[index + 1] - 1 : source.bytes.count
        var lineClass = LineClass.blank
        for offset in start..<max(start, end) where !isSpace(source.bytes[offset]) {
            if !covered[offset] {
                return .code
            }
            lineClass = .comment
        }
        return lineClass
    }
}

private struct Match {
    let at: Int
    let text: Int
    let tag: String
}

/// Finds '@', a requested tag, one or more spaces or tabs, and a character
/// that is not whitespace, inside one comment's content.
private func findMatches(_ bytes: [UInt8], within span: CommentSpan, tags: [[UInt8]]) -> [Match] {
    var found: [Match] = []
    var at = span.start
    while at < span.end {
        defer { at += 1 }
        guard bytes[at] == UInt8(ascii: "@") else {
            continue
        }
        for tag in tags {
            let after = at + 1 + tag.count
            guard after <= span.end, Array(bytes[(at + 1)..<after]) == tag else {
                continue
            }
            var text = after
            while text < span.end, bytes[text] == 0x20 || bytes[text] == 0x09 {
                text += 1
            }
            if text > after, text < span.end, !isSpace(bytes[text]) {
                found.append(Match(at: at, text: text, tag: String(decoding: tag, as: UTF8.self)))
            }
        }
    }
    return found
}

/// Reports the requested tags found in comments, each with its text and its
/// binding: the first entry of the inventory that starts on the first line
/// after it that is neither blank nor comment-only, unless more than six
/// blank lines or the end of the file come first.
///
/// @implements req.swiftadapter.a8eafe610615 Read annotations only from comments and bind them
func annotations(_ source: Source, tags: [String], declarations: [Declaration], tests: [TestEntry], role: String) -> [Annotation] {
    if tags.isEmpty {
        return []
    }
    let tagBytes = tags.map { Array($0.utf8) }
    let (spans, covered) = commentSpans(source)
    let classes = classify(source, covered: covered)
    var found: [Annotation] = []
    for span in spans {
        let matches = findMatches(source.bytes, within: span, tags: tagBytes)
        for (index, match) in matches.enumerated() {
            var end = span.end
            if let newline = source.bytes[match.text..<span.end].firstIndex(of: UInt8(ascii: "\n")) {
                end = newline
            }
            if index + 1 < matches.count, matches[index + 1].at < end {
                end = matches[index + 1].at
            }
            var trimmed = end
            while trimmed > match.text, isSpace(source.bytes[trimmed - 1]) {
                trimmed -= 1
            }
            let line = source.lineIndex(match.at)
            found.append(Annotation(
                tag: match.tag,
                text: String(decoding: source.bytes[match.text..<trimmed], as: UTF8.self),
                line: line + 1,
                column: match.at - source.lineStarts[line] + 1,
                binding: bind(classes, line: line, declarations: declarations, tests: tests, role: role)
            ))
        }
    }
    return found.sorted { $0.line != $1.line ? $0.line < $1.line : $0.column < $1.column }
}

private func bind(_ classes: [LineClass], line: Int, declarations: [Declaration], tests: [TestEntry], role: String) -> Annotation.Binding? {
    var blank = 0
    var next = line + 1
    while next < classes.count {
        defer { next += 1 }
        switch classes[next] {
        case .blank:
            blank += 1
            if blank > blankLinesAllowed {
                return nil
            }
            continue
        case .comment:
            continue
        case .code:
            break
        }
        let target = next + 1
        if role == "test" {
            return tests.firstIndex { $0.line == target }.map { .test($0) }
        }
        return declarations.firstIndex { $0.line == target }.map { .declaration($0) }
    }
    return nil
}
