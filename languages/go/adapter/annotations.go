package adapter

import (
	"bytes"
	"cmp"
	"slices"
)

type binding struct {
	Declaration *int `json:"declaration,omitempty"`
	Test        *int `json:"test,omitempty"`
}

type annotation struct {
	Tag     string   `json:"tag"`
	Text    string   `json:"text"`
	Line    int      `json:"line"`
	Column  int      `json:"column"`
	Binding *binding `json:"binding"`
}

// blankLinesAllowed is how many blank lines may come between an annotation
// and the line it binds to.
const blankLinesAllowed = 6

type lineClass int

const (
	blankLine lineClass = iota
	commentLine
	codeLine
)

// span is the byte range of a comment's content, without its delimiters.
type span struct{ start, end int }

func isSpace(character byte) bool {
	return character == ' ' || character == '\t' || character == '\r' || character == '\v' || character == '\f' ||
		character == '\n'
}

// commentSpans finds the comments of a file from its syntax tree and reads
// each one's extent from the bytes: the Go scanner strips '\r' from a
// comment's text, which would misplace everything after one. It returns the
// content of each comment and a mask of the bytes comments cover.
func commentSpans(src *source) ([]span, []bool) {
	spans := []span{}
	covered := make([]bool, len(src.content))
	for _, group := range src.file.Comments {
		for _, comment := range group.List {
			start := src.offset(comment.Slash)
			var contentEnd, end int
			if src.content[start+1] == '/' {
				end = len(src.content)
				if newline := bytes.IndexByte(src.content[start:], '\n'); newline >= 0 {
					end = start + newline
				}
				contentEnd = end
			} else {
				closing := bytes.Index(src.content[start+2:], []byte("*/"))
				contentEnd = start + 2 + closing
				end = contentEnd + 2
			}
			for index := start; index < end; index++ {
				covered[index] = true
			}
			spans = append(spans, span{start: start + 2, end: contentEnd})
		}
	}
	return spans, covered
}

// classify marks each line blank, comment-only, or code.
func classify(src *source, covered []bool) []lineClass {
	classes := make([]lineClass, len(src.lines))
	for index, start := range src.lines {
		end := len(src.content)
		if index+1 < len(src.lines) {
			end = src.lines[index+1] - 1
		}
		class := blankLine
		for offset := start; offset < end; offset++ {
			if isSpace(src.content[offset]) {
				continue
			}
			if !covered[offset] {
				class = codeLine
				break
			}
			class = commentLine
		}
		classes[index] = class
	}
	return classes
}

// match is one annotation found in a comment: where its '@' is and where its
// text starts.
type match struct {
	at, text int
	tag      string
}

// findMatches finds '@', a requested tag, one or more spaces or tabs, and a
// character that is not whitespace, inside one comment's content.
func findMatches(content []byte, within span, tags []string) []match {
	found := []match{}
	for at := within.start; at < within.end; at++ {
		if content[at] != '@' {
			continue
		}
		for _, tag := range tags {
			after := at + 1 + len(tag)
			if after > within.end || string(content[at+1:after]) != tag {
				continue
			}
			text := after
			for text < within.end && (content[text] == ' ' || content[text] == '\t') {
				text++
			}
			if text > after && text < within.end && !isSpace(content[text]) {
				found = append(found, match{at: at, text: text, tag: tag})
			}
		}
	}
	return found
}

// annotations reports the requested tags found in comments, each with its
// text and its binding: the first entry of the inventory that starts on the
// first line after it that is neither blank nor comment-only, unless more
// than six blank lines or the end of the file come first.
//
// @implements req.goadapter.1a6879a7a0b8 Read annotations only from comments and bind them
func annotations(src *source, tags []string, declared []declaration, tested []test, role string) []annotation {
	found := []annotation{}
	if len(tags) == 0 {
		return found
	}
	spans, covered := commentSpans(src)
	classes := classify(src, covered)
	for _, within := range spans {
		matches := findMatches(src.content, within, tags)
		for index, current := range matches {
			end := within.end
			if newline := bytes.IndexByte(src.content[current.text:within.end], '\n'); newline >= 0 {
				end = current.text + newline
			}
			if index+1 < len(matches) && matches[index+1].at < end {
				end = matches[index+1].at
			}
			line := lineOf(src.lines, current.at)
			found = append(found, annotation{
				Tag:     current.tag,
				Text:    string(bytes.TrimRight(src.content[current.text:end], " \t\r\n\v\f")),
				Line:    line + 1,
				Column:  current.at - src.lines[line] + 1,
				Binding: bind(classes, line, declared, tested, role),
			})
		}
	}
	slices.SortStableFunc(found, func(a, b annotation) int {
		return cmp.Or(cmp.Compare(a.Line, b.Line), cmp.Compare(a.Column, b.Column))
	})
	return found
}

// lineOf is the 0-based line that holds an offset.
func lineOf(starts []int, offset int) int {
	line, found := slices.BinarySearch(starts, offset)
	if !found {
		line--
	}
	return line
}

func bind(classes []lineClass, line int, declared []declaration, tested []test, role string) *binding {
	blank := 0
	for next := line + 1; next < len(classes); next++ {
		switch classes[next] {
		case blankLine:
			if blank++; blank > blankLinesAllowed {
				return nil
			}
			continue
		case commentLine:
			continue
		}
		target := next + 1
		if role == "test" {
			for index := range tested {
				if tested[index].Line == target {
					return &binding{Test: &index}
				}
			}
			return nil
		}
		for index := range declared {
			if declared[index].Line == target {
				return &binding{Declaration: &index}
			}
		}
		return nil
	}
	return nil
}
