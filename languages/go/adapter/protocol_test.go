package adapter

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// @verifies scn.goadapter.4dc634708a47.unit
func TestDescribeGo(t *testing.T) {
	output, code := Answer([]byte(`{"protocolVersion": 1, "operation": "describe"}`))
	if code != 0 {
		t.Fatalf("exit code %d", code)
	}
	want := `{"protocolVersion":1,"adapter":{"name":"stele-go","version":"0.1.0"},"protocolVersions":[1],` +
		`"languages":[{"id":"go","extensions":[".go"]}]}` + "\n"
	if string(output) != want {
		t.Fatalf("got %s, want %s", output, want)
	}
}

func TestVersionMatchesPackageJSON(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "package.json"))
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(data, &manifest); err != nil {
		t.Fatal(err)
	}
	if manifest.Version != Version {
		t.Fatalf("package.json has version %s, the adapter %s", manifest.Version, Version)
	}
}

func refusal(t *testing.T, input string) (string, []int) {
	t.Helper()
	output, code := Answer([]byte(input))
	if code != 2 {
		t.Fatalf("exit code %d for %s: %s", code, input, output)
	}
	var response struct {
		ProtocolVersions []int `json:"protocolVersions"`
		Error            struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(output, &response); err != nil {
		t.Fatal(err)
	}
	if response.Error.Message == "" {
		t.Fatalf("no message for %s", input)
	}
	return response.Error.Code, response.ProtocolVersions
}

// @verifies scn.goadapter.4fad5ab84840.unit
func TestRefuseAnotherProtocolVersionBeforeItsFields(t *testing.T) {
	code, versions := refusal(t, `{"protocolVersion": 2, "operation": "analyze", "fieldOfAFutureVersion": true}`)
	assertEqual(t, code, "unsupported-version")
	assertEqual(t, versions, []int{1})
}

func TestRefuseInvalidRequests(t *testing.T) {
	root := t.TempDir()
	for input, want := range map[string]string{
		`{"protocolVersion": 1, "operation": `: "invalid-request",
		`[1]`:                                  "invalid-request",
		`{"protocolVersion": 1, "operation": "describe"} {}`:                                                                                      "invalid-request",
		`{"protocolVersion": 1, "operation": "describe", "depth": 2}`:                                                                             "invalid-request",
		`{"operation": "describe"}`:                                                                                                               "invalid-request",
		`{"protocolVersion": 1.5, "operation": "describe"}`:                                                                                       "invalid-request",
		`{"protocolVersion": 1, "operation": "format"}`:                                                                                           "unsupported-operation",
		`{"protocolVersion": 1, "operation": "analyze", "root": "project", "tags": [], "files": [{"path": "a.go"}]}`:                              "invalid-request",
		`{"protocolVersion": 1, "operation": "analyze", "root": "` + root + `", "tags": [], "files": []}`:                                         "invalid-request",
		`{"protocolVersion": 1, "operation": "analyze", "root": "` + root + `", "tags": ["verifies", "implements"], "files": [{"path": "a.go"}]}`: "invalid-request",
		`{"protocolVersion": 1, "operation": "analyze", "root": "` + root + `", "tags": [], "files": [{"path": "a.go"}, {"path": "a.go"}]}`:       "invalid-request",
		`{"protocolVersion": 1, "operation": "analyze", "root": "` + root + `", "tags": [], "files": [{"path": "a.go", "size": 1}]}`:              "invalid-request",
		`{"protocolVersion": 1, "operation": "analyze", "root": "` + root + `", "tags": [], "files": [{"path": "./a.go"}]}`:                       "invalid-request",
	} {
		if code, _ := refusal(t, input); code != want {
			t.Errorf("%s: got %s, want %s", input, code, want)
		}
	}
}

// @verifies scn.goadapter.a742b5785afb.unit
func TestRefuseAPathThatEscapesTheRoot(t *testing.T) {
	parent := t.TempDir()
	root := filepath.Join(parent, "root")
	if err := os.MkdirAll(filepath.Join(root, "cart"), 0o755); err != nil {
		t.Fatal(err)
	}
	outside := filepath.Join(parent, "outside.go")
	if err := os.WriteFile(outside, []byte("package outside\n\nfunc Secret() {}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	request := `{"protocolVersion": 1, "operation": "analyze", "root": "` + root +
		`", "tags": ["implements"], "files": [{"path": "cart/../../outside.go"}]}`
	output, code := Answer([]byte(request))
	if code != 2 || bytes.Contains(output, []byte("Secret")) {
		t.Fatalf("exit code %d: %s", code, output)
	}
	errorCode, _ := refusal(t, request)
	assertEqual(t, errorCode, "invalid-request")
}

// @verifies scn.goadapter.e1dcd2a10330.unit
func TestAnswerTheSameBytesWhateverTheOrderOfTheFiles(t *testing.T) {
	root := writeProject(t, map[string]string{
		"go.mod":    "module example.com/shop\n",
		"a.go":      lines("package shop", "", `import "example.com/shop/b"`, "", "// @implements req.shop.1a2b3c4d5e6f", "func A() {}"),
		"a_test.go": lines("package shop", "", `import "testing"`, "", "// @verifies scn.shop.2b3c4d5e6f7a.unit", "func TestA(t *testing.T) {}"),
		"b.go":      lines("package shop", "", "const B = 1"),
		"b/b.go":    lines("package b"),
	})
	onDisk := map[string]*string{"a.go": nil, "a_test.go": nil, "b.go": nil}
	forward, code := Answer(requestBytes(t, root, onDisk, []string{"b.go", "a_test.go", "a.go"}))
	if code != 0 {
		t.Fatalf("exit code %d: %s", code, forward)
	}
	reversed, _ := Answer(requestBytes(t, root, onDisk, []string{"a.go", "a_test.go", "b.go"}))
	if !bytes.Equal(forward, reversed) {
		t.Fatalf("outputs differ:\n%s\n%s", forward, reversed)
	}
	var response decodedResponse
	if err := json.Unmarshal(forward, &response); err != nil {
		t.Fatal(err)
	}
	paths := []string{}
	for _, file := range response.Files {
		paths = append(paths, file.Path)
	}
	assertEqual(t, paths, []string{"a.go", "a_test.go", "b.go"})
}
