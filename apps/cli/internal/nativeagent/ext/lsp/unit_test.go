package lsp

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/toolschema"
)

func TestToolSchemasAreValid(t *testing.T) {
	if err := toolschema.Check(schemas, []string{"lsp_diagnostics", "lsp_fix"}); err != nil {
		t.Fatal(err)
	}
	if diagnosticsDefinition("/a", "/c").Name != "lsp_diagnostics" || fixDefinition("/a", "/c", nil).Name != "lsp_fix" {
		t.Fatal("tool names changed")
	}
}

func TestCatalogKeepsPiLspPolicies(t *testing.T) {
	servers := defaultServers()
	if len(servers) != 28 || servers[0].name != "biome" {
		t.Fatalf("catalog has %d servers, first %s", len(servers), servers[0].name)
	}
	byName := map[string]serverSpec{}
	for _, s := range servers {
		if _, dup := byName[s.name]; dup {
			t.Fatalf("duplicate %s", s.name)
		}
		byName[s.name] = s
		if !s.isDefault {
			t.Fatalf("%s is not marked default", s.name)
		}
	}
	if byName["rust-analyzer"].pullGrace != 5*time.Second ||
		byName["intelephense"].diagnosticsSettle != 4*time.Second ||
		byName["lua-language-server"].pushGrace != 3*time.Second ||
		byName["haskell-language-server"].pushGrace != 3*time.Second {
		t.Fatal("per-server timings changed")
	}
	for _, name := range []string{"dart", "terraform-ls", "gleam", "tinymist"} {
		if byName[name].pushGrace != 2*time.Second {
			t.Fatalf("%s grace", name)
		}
	}
	biome := bindServer(byName["biome"])
	if biome.languageID("src/app.ts") != "typescript" || biome.languageID("x.unknownext") != "unknownext" {
		t.Fatal("language ids")
	}
	if !biome.isSupportedFile("a.tsx") || biome.isSupportedFile("a.go") || biome.isSupportedFile(".ts") {
		t.Fatal("extension routing")
	}
}

func writeConfig(t *testing.T, content string) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "lsp.json"), []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestConfigMergesByNameOverTheCatalog(t *testing.T) {
	missing, err := loadRuntime(t.TempDir())
	if err != nil || len(missing.servers) != 28 || missing.timeout != 20*time.Second {
		t.Fatalf("no config: %v %d %v", err, len(missing.servers), missing.timeout)
	}
	dir := writeConfig(t, `{"timeout": 1500, "servers": {
		"biome": {"command": ["bun", "x", "biome", "lsp-proxy"], "extensions": ["ts"], "skipDirectories": ["gen"]},
		"mine": {"command": ["mine-lsp"], "extensions": [".mine"], "env": {"PATH": "/x"},
			"diagnosticsSettleMs": 10, "initialization": {"a": 1}}}}`)
	runtime, err := loadRuntime(dir)
	if err != nil {
		t.Fatal(err)
	}
	if runtime.timeout != 1500*time.Millisecond || len(runtime.servers) != 29 {
		t.Fatalf("timeout %v servers %d", runtime.timeout, len(runtime.servers))
	}
	biome, mine, gopls := runtime.servers[0], runtime.servers[28], runtime.servers[4]
	if biome.name != "biome" || biome.command != "bun" || biome.isDefault || !biome.skipDirs["gen"] ||
		!biome.skipDirs["node_modules"] || !reflect.DeepEqual(biome.extensions, []string{".ts"}) {
		t.Fatalf("biome = %+v", biome)
	}
	if mine.name != "mine" || mine.isDefault || mine.env["PATH"] != "/x" ||
		mine.diagnosticsSettle != 10*time.Millisecond {
		t.Fatalf("mine = %+v", mine)
	}
	if gopls.name != "gopls" || !gopls.isDefault {
		t.Fatalf("gopls = %+v", gopls)
	}
	bare, err := loadRuntime(writeConfig(t, `{"mine": {"command": ["m"], "extensions": ["x"]}}`))
	if err != nil || len(bare.servers) != 29 || bare.servers[28].name != "mine" {
		t.Fatalf("bare map: %v", err)
	}
}

func TestConfigRejectsInvalidContent(t *testing.T) {
	cases := map[string]string{
		`[]`:                                   "must be a JSON object",
		`{"timeout": 5}`:                       "requires the wrapper shape",
		`{"command": ["x"], "extensions": []}`: "looks like a single server entry",
		`{"servers": []}`:                      "servers must be an object",
		`{"timeout": 0, "servers": {}}`:        "timeout must be a positive number",

		`{"a": {"command": [], "extensions": []}}`: "command must contain at least one string",

		`{"a": {"command": ["x"], "extensions": [], "skipDirectories": ["a/b"]}}`: "names without path separators",
		`{"a": {"command": ["x"], "extensions": [], "diagnosticsSettleMs": -1}}`:  "Ms must be a positive number",
		`{"a": {"command": ["x"], "extensions": [], "env": {"A": 1}}}`:            "only string values",
		`{"a": 1}`: "~/.yishan/agent/lsp.json.a must be an object",
	}
	for content, want := range cases {
		_, err := loadRuntime(writeConfig(t, content))
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: err = %v, want %q", content, err, want)
		}
	}
}

func testServer(name string, extensions ...string) resolvedServer {
	return bindServer(serverSpec{name: name, command: []string{name}, extensions: extensions})
}

func tree(t *testing.T, files ...string) string {
	t.Helper()
	root, _ := filepath.EvalSymlinks(t.TempDir())
	for _, file := range files {
		path := filepath.Join(root, file)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("x\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

func TestDiscoveryHonorsSkipDirectoriesLimitAndRoot(t *testing.T) {
	root := tree(t, "src/main.go", "target/gen.go", "vendor/dep.go", "a.go", "b.go", "notes.txt")
	server := testServer("gopls", ".go")
	files, err := discoverSupportedFiles(server, root, nil, 50)
	want := []string{filepath.Join(root, "a.go"), filepath.Join(root, "b.go"), filepath.Join(root, "src", "main.go")}
	if err != nil || !reflect.DeepEqual(files, want) {
		t.Fatalf("files = %v, %v", files, err)
	}
	limited, _ := discoverSupportedFiles(server, root, nil, 2)
	if len(limited) != 2 {
		t.Fatalf("limit: %v", limited)
	}
	explicit, _ := discoverSupportedFiles(server, root, []string{"target"}, 50)
	if !reflect.DeepEqual(explicit, []string{filepath.Join(root, "target", "gen.go")}) {
		t.Fatalf("explicit = %v", explicit)
	}
	if _, err := discoverSupportedFiles(server, root, []string{"../outside"}, 10); err == nil ||
		!strings.Contains(err.Error(), "escapes workspace root") {
		t.Fatalf("escape: %v", err)
	}
	if _, err := discoverSupportedFiles(server, root, []string{"missing"}, 10); err == nil {
		t.Fatal("missing path accepted")
	}
	if _, err := resolveSingleFile(
		server,
		root,
		"notes.txt",
	); err == nil ||
		!strings.Contains(err.Error(), "supported file") {
		t.Fatalf("single file: %v", err)
	}
	if _, err := resolveRoot(filepath.Join(root, "missing"), root); err == nil {
		t.Fatal("missing root accepted")
	}
}

func TestSelectionFiltersNamesAndDropsRoutesWithoutFiles(t *testing.T) {
	root := tree(t, "a.ts")
	ts, alsoTS := testServer("ts", ".ts"), testServer("also-ts", ".ts")
	selected, err := selectDiagnosticRoutes([]resolvedServer{ts, alsoTS}, diagnosticParams{
		Root: root, Server: json.RawMessage(`["ts"]`),
	}, root, 50)
	if err != nil || len(selected.routes) != 1 || selected.routes[0].server.name != "ts" {
		t.Fatalf("routes = %+v, %v", selected.routes, err)
	}
	_, err = selectDiagnosticRoutes(
		[]resolvedServer{ts, alsoTS},
		diagnosticParams{Server: json.RawMessage(`"missing"`)},
		root,
		50,
	)
	want := "Unknown LSP server(s): missing. Configured LSP servers: ts, also-ts. " +
		"Omit the server parameter to select matching servers automatically."
	if err == nil || err.Error() != want {
		t.Fatalf("err = %v", err)
	}
	_, err = selectDiagnosticRoutes([]resolvedServer{testServer("other", ".bar")}, diagnosticParams{}, root, 50)
	if err == nil || !strings.HasPrefix(err.Error(), "No supported files found.") {
		t.Fatalf("err = %v", err)
	}
	_, _, err = selectFixServer([]resolvedServer{ts, alsoTS}, fixParams{Path: "a.ts"}, root)
	if err == nil || !strings.Contains(err.Error(), "Multiple LSP servers support a.ts: ts, also-ts") {
		t.Fatalf("ambiguous: %v", err)
	}
	if _, picked, err := selectFixServer(
		[]resolvedServer{ts, alsoTS},
		fixParams{Path: "a.ts", Server: "also-ts"},
		root,
	); err != nil ||
		picked.name != "also-ts" {
		t.Fatalf("named: %v", err)
	}
	if _, _, err := selectFixServer([]resolvedServer{ts}, fixParams{Path: "b.rs"}, root); err == nil ||
		!strings.Contains(err.Error(), "No fix route supports b.rs") {
		t.Fatalf("no route: %v", err)
	}
}

func TestSelectionSkipsMissingDefaultsButKeepsExplicitOnes(t *testing.T) {
	root := tree(t, "main.foo")
	bin := filepath.Join(root, "bin")
	if err := os.Mkdir(bin, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(bin, "available-lsp"), []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	available := bindServer(
		serverSpec{name: "available", command: []string{"available-lsp"}, extensions: []string{".foo"},
			env: map[string]string{"PATH": bin}, isDefault: true},
	)
	missing := bindServer(serverSpec{name: "missing", command: []string{"./missing-lsp"}, extensions: []string{".foo"},
		isDefault: true})
	selected, err := selectDiagnosticRoutes([]resolvedServer{available, missing}, diagnosticParams{}, root, 50)
	if err != nil || len(selected.routes) != 1 || selected.routes[0].server.name != "available" ||
		len(selected.skipped) != 1 || selected.skipped[0].server.name != "missing" {
		t.Fatalf("selected = %+v, %v", selected, err)
	}
	explicit, err := selectDiagnosticRoutes([]resolvedServer{available, missing}, diagnosticParams{
		Server: json.RawMessage(`"missing"`),
	}, root, 50)
	if err != nil || len(explicit.routes) != 1 || explicit.routes[0].server.name != "missing" {
		t.Fatalf("explicit = %+v, %v", explicit, err)
	}
}

func TestSkippedServersAreReportedOnlyWhenRelevant(t *testing.T) {
	root := tree(t, "src/main.rs", "Makefile")
	if err := os.MkdirAll(filepath.Join(root, "src", ".hidden"), 0o755); err != nil {
		t.Fatal(err)
	}
	skipped := []route{{server: testServer("rust-analyzer", ".rs"), reason: "rust-analyzer command missing"}}
	cases := []struct {
		ran   int
		paths []string
		want  bool
	}{
		{1, nil, false}, {0, nil, true}, {1, []string{"src/main.rs"}, true}, {1, []string{"src/"}, true},
		{1, []string{"src"}, true}, {1, []string{"src/.hidden/"}, true}, {1, []string{"Makefile"}, false},
		{1, []string{"src/app.ts"}, false}, {1, []string{"src/new.rs"}, true}, {0, []string{"src/app.ts"}, false},
		{0, []string{"src/main.rs"}, true},
	}
	for _, c := range cases {
		if got := reportSkippedServers(skipped, c.ran, c.paths, root); got != c.want {
			t.Errorf("ran %d paths %v = %v, want %v", c.ran, c.paths, got, c.want)
		}
	}
}

func edit(startLine, startChar, endLine, endChar int, text string) textEdit {
	return textEdit{
		Range:   lspRange{Start: position{startLine, startChar}, End: position{endLine, endChar}},
		NewText: text,
	}
}

func TestEditsApplyInReverseOrderAndDetectConflicts(t *testing.T) {
	text := "one\ntwo\nthree"
	if got := offsetToPosition(text, 5); got != (position{1, 1}) {
		t.Fatalf("position = %+v", got)
	}
	if got := offsetToPosition("abc", 99); got != (position{0, 3}) {
		t.Fatalf("clamped = %+v", got)
	}
	if got := applyEdits(text, []textEdit{edit(0, 0, 0, 3, "ONE"), edit(2, 5, 2, 5, "!")}); got != "ONE\ntwo\nthree!" {
		t.Fatalf("applied = %q", got)
	}
	if got := applyEdits("a😀b", []textEdit{edit(0, 3, 0, 4, "B")}); got != "a😀B" {
		t.Fatalf("utf-16 offsets = %q", got)
	}
	if !hasConflictingEdits(text, []textEdit{edit(0, 0, 0, 2, ""), edit(0, 1, 0, 3, "")}) {
		t.Fatal("overlap not detected")
	}
	if hasConflictingEdits(text, []textEdit{edit(0, 0, 0, 0, "a"), edit(0, 0, 0, 0, "b")}) {
		t.Fatal("two insertions conflict")
	}
}

func TestCollectEditsFromBothWorkspaceEditShapes(t *testing.T) {
	var flat, documents workspaceEdit
	one := `[{"range":{"start":{"line":0,"character":0},"end":{"line":0,"character":0}},"newText":"x"}]`
	_ = json.Unmarshal([]byte(`{"changes":{"file:///a.ts":`+one+`}}`), &flat)
	_ = json.Unmarshal([]byte(`{"documentChanges":[{"textDocument":{"uri":"file:///a.ts"},"edits":`+one+
		`},{"textDocument":{"uri":"file:///b.ts"},"edits":[]},{"kind":"create","uri":"file:///c.ts"}]}`), &documents)
	if len(collectEditsForURI(&flat, "file:///a.ts")) != 1 || len(collectEditsForURI(&flat, "file:///b.ts")) != 0 ||
		len(collectEditsForURI(&documents, "file:///a.ts")) != 1 || len(collectEditsForURI(nil, "x")) != 0 {
		t.Fatal("edits collected wrongly")
	}
}
