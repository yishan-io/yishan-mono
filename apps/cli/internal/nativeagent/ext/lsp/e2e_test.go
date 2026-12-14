package lsp

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
)

// workspace sets up an agent dir whose lsp.json defines a "fake" server, run
// through a script on PATH that starts this test binary in the given scenario,
// and a project directory with the named files.
func workspace(t *testing.T, scenario, timing string, files map[string]string) (agentDir, project string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("uses a shell script as the language server")
	}
	bin := t.TempDir()
	script := "#!/bin/sh\nFAKE_LSP=1 exec " + os.Args[0] + " \"$@\"\n"
	if err := os.WriteFile(filepath.Join(bin, "fakelsp"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	agentDir, project = t.TempDir(), t.TempDir()
	config := `{"timeout": 5000, "servers": {"fake": {"command": ["fakelsp", "` + scenario +
		`"], "extensions": ["foo"]` + timing + `}}}`
	if err := os.WriteFile(filepath.Join(agentDir, "lsp.json"), []byte(config), 0o644); err != nil {
		t.Fatal(err)
	}
	project, _ = filepath.EvalSymlinks(project)
	for name, text := range files {
		if err := os.WriteFile(filepath.Join(project, name), []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return agentDir, project
}

func callDiagnostics(t *testing.T, agentDir, project, params string) (string, diagnosticsDetails, error) {
	t.Helper()
	result, err := executeDiagnostics(context.Background(), agentDir, project, json.RawMessage(params))
	if err != nil {
		return "", diagnosticsDetails{}, err
	}
	return result.Content[0].(ai.TextContent).Text, result.Details.(diagnosticsDetails), nil
}

func TestPullDiagnostics(t *testing.T) {
	agentDir, project := workspace(t, "pull", "", map[string]string{"a.foo": "one\n"})
	text, details, err := callDiagnostics(t, agentDir, project, `{"server": "fake"}`)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"fake diagnostics\n\n", "fake LSP diagnostics: 1 diagnostic(s) across 1 file(s).",
		"a.foo:1:1: error fixture: pull diagnostic"} {
		if !strings.Contains(text, want) {
			t.Fatalf("missing %q in:\n%s", want, text)
		}
	}
	if details.Root != project || len(details.Routes) != 1 || details.Routes[0].Details.Summary.Diagnostics != 1 {
		t.Fatalf("details = %+v", details)
	}
	encoded, _ := json.Marshal(details)
	if !strings.Contains(string(encoded), `"data":"kept"`) {
		t.Fatalf("unknown diagnostic fields were dropped: %s", encoded)
	}
}

func TestPushDiagnosticsSettleOnTheLatestPublication(t *testing.T) {
	agentDir, project := workspace(t, "push-sequence", `, "diagnosticsSettleMs": 80`,
		map[string]string{"a.foo": "x\n"})
	text, _, err := callDiagnostics(t, agentDir, project, `{}`)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(text, "2 diagnostic(s) across 1 file(s)") || !strings.Contains(text, "second") {
		t.Fatalf("text = %s", text)
	}
}

func TestSilentPushServerCountsAsCleanAfterGrace(t *testing.T) {
	agentDir, project := workspace(t, "push-silent", `, "pushDiagnosticsGraceMs": 60`,
		map[string]string{"a.foo": "x\n"})
	text, _, err := callDiagnostics(t, agentDir, project, `{}`)
	if err != nil || !strings.Contains(text, "a.foo: no diagnostics") {
		t.Fatalf("text = %s, err = %v", text, err)
	}
}

func TestLatePushDiagnosticBeatsTheGrace(t *testing.T) {
	agentDir, project := workspace(t, "push-silent-then-diagnostic",
		`, "pushDiagnosticsGraceMs": 400, "diagnosticsSettleMs": 30`, map[string]string{"a.foo": "x\n"})
	text, _, err := callDiagnostics(t, agentDir, project, `{}`)
	if err != nil || !strings.Contains(text, "late push-only diagnostic") {
		t.Fatalf("text = %s, err = %v", text, err)
	}
}

func TestEmptyPullWaitsForPushWithinTheGrace(t *testing.T) {
	agentDir, project := workspace(t, "pull-empty-then-push",
		`, "pullDiagnosticsGraceMs": 600, "diagnosticsSettleMs": 30`, map[string]string{"a.foo": "x\n"})
	text, _, err := callDiagnostics(t, agentDir, project, `{}`)
	if err != nil || !strings.Contains(text, "late pull-capable diagnostic") {
		t.Fatalf("text = %s, err = %v", text, err)
	}
}

func TestAllFilesAreOpenedBeforePushPublicationsAreAwaited(t *testing.T) {
	agentDir, project := workspace(t, "batch-push", `, "diagnosticsSettleMs": 30`,
		map[string]string{"a.foo": "x\n", "b.foo": "x\n", "c.foo": "x\n"})
	text, details, err := callDiagnostics(t, agentDir, project, `{}`)
	if err != nil {
		t.Fatal(err)
	}
	if got := details.Routes[0].Details.Summary; got.Files != 3 || got.Diagnostics != 3 {
		t.Fatalf("summary = %+v\n%s", got, text)
	}
}

func TestFixPreviewDoesNotWriteAndWriteDoes(t *testing.T) {
	agentDir, project := workspace(t, "fix", `, "diagnosticsSettleMs": 30`, map[string]string{"a.foo": "one\ntwo\n"})
	file := filepath.Join(project, "a.foo")
	raw := json.RawMessage(`{"path": "a.foo"}`)
	result, err := executeFix(context.Background(), agentDir, project, raw, mayWriteAll)
	if err != nil {
		t.Fatal(err)
	}
	text := result.Content[0].(ai.TextContent).Text
	details := result.Details.(fixDetails)
	if !strings.HasPrefix(text, "fake LSP fix computed changes for a.foo.\n\nONE\ntwo\n") || !details.Changed ||
		details.Text == nil || *details.Text != "ONE\ntwo\n" || details.Kind != "source.fixAll" {
		t.Fatalf("preview = %q %+v", text, details)
	}
	if got := details.AppliedActions; len(got) != 1 || got[0].Title != "Fix all:resolved" || len(details.Actions) != 2 {
		t.Fatalf("actions = %+v", details)
	}
	if data, _ := os.ReadFile(file); string(data) != "one\ntwo\n" {
		t.Fatalf("preview wrote the file: %q", data)
	}
	raw = json.RawMessage(`{"path":"a.foo","write":true}`)
	result, err = executeFix(context.Background(), agentDir, project, raw, mayWriteAll)
	if err != nil {
		t.Fatal(err)
	}
	if got := result.Content[0].(ai.TextContent).Text; got != "fake LSP fix updated a.foo." {
		t.Fatalf("text = %q", got)
	}
	if result.Details.(fixDetails).Text != nil {
		t.Fatal("a written fix must not carry text")
	}
	if data, _ := os.ReadFile(file); string(data) != "ONE\ntwo\n" {
		t.Fatalf("file = %q", data)
	}
}

func TestMissingExplicitCommandIsAnErrorWithTheHint(t *testing.T) {
	agentDir, project := workspace(t, "pull", "", map[string]string{"a.foo": "x\n"})
	config := `{"servers": {"ghost": {"command": ["no-such-lsp-binary"], "extensions": [".foo"]}}}`
	if err := os.WriteFile(filepath.Join(agentDir, "lsp.json"), []byte(config), 0o644); err != nil {
		t.Fatal(err)
	}
	_, _, err := callDiagnostics(t, agentDir, project, `{}`)
	want := "ghost LSP command not found: no-such-lsp-binary. Install ghost or update its command in " +
		"~/.yishan/agent/lsp.json."
	if err == nil || err.Error() != want {
		t.Fatalf("err = %v", err)
	}
}

func mayWriteAll(context.Context, string, string) error { return nil }

func TestFixAsksBeforeItWrites(t *testing.T) {
	agentDir, project := workspace(t, "fix", `, "diagnosticsSettleMs": 30`, map[string]string{"a.foo": "one\ntwo\n"})
	file := filepath.Join(project, "a.foo")
	refused := errors.New("outside the limits")
	refuse := func(_ context.Context, tool, path string) error {
		if tool != "lsp_fix" || path != file {
			t.Errorf("asked for %s to write %s, want lsp_fix and %s", tool, path, file)
		}
		return refused
	}
	raw := json.RawMessage(`{"path":"a.foo","write":true}`)
	if _, err := executeFix(t.Context(), agentDir, project, raw, refuse); !errors.Is(err, refused) {
		t.Errorf("err = %v, want the refusal", err)
	}
	if content, _ := os.ReadFile(file); string(content) != "one\ntwo\n" {
		t.Errorf("the file was written: %q", content)
	}
}
