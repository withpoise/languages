// Command stele-language-go is the stele-go language adapter: it reads one
// language-adapter protocol request from standard input, writes the response
// to standard output, and exits with 0 when it answered and 2 when it refused
// the request.
package main

import (
	"fmt"
	"io"
	"os"

	"github.com/jensvansteen/stele-languages/languages/go/adapter"
)

// main answers one request from standard input.
//
// @implements req.goadapter.736468e20d0b Build one executable that speaks the protocol
func main() {
	input, err := io.ReadAll(os.Stdin)
	if err != nil {
		fmt.Fprintf(os.Stderr, "stele-language-go: cannot read the request: %v\n", err)
		os.Exit(1)
	}
	output, code := adapter.Answer(input)
	if _, err := os.Stdout.Write(output); err != nil {
		fmt.Fprintf(os.Stderr, "stele-language-go: cannot write the response: %v\n", err)
		os.Exit(1)
	}
	os.Exit(code)
}
