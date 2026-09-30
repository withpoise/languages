package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// @verifies scn.goadapter.069fcd030485.integration
func TestConformance(t *testing.T) {
	adapterDirectory, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	root := filepath.Join(adapterDirectory, "..", "..")
	stele := filepath.Join(root, ".stele", "node_modules", ".bin", "stele")
	if _, err := os.Stat(stele); err != nil {
		t.Skip("the pinned Stele is not installed; run pnpm stele:install")
	}
	build := exec.Command("go", "build", "-trimpath", "-o", "dist/stele-language-go", "./cmd/stele-language-go")
	build.Dir = adapterDirectory
	if output, err := build.CombinedOutput(); err != nil {
		t.Fatalf("go build: %v\n%s", err, output)
	}
	run := exec.Command(stele, "language", "conformance", "--cases", "cases/go", "--", "languages/go/dist/stele-language-go")
	run.Dir = root
	output, err := run.CombinedOutput()
	if err != nil {
		t.Fatalf("conformance: %v\n%s", err, output)
	}
	for _, passed := range []string{"✓ go/declarations", "✓ protocol/unknown-field", "✓ local/test-names"} {
		if !strings.Contains(string(output), passed) {
			t.Errorf("%q is missing from\n%s", passed, output)
		}
	}
	if strings.Contains(string(output), "✗") {
		t.Errorf("a case failed:\n%s", output)
	}
}
