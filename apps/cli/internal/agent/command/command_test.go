package command

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBuildCommand_ArgsPerAgent(t *testing.T) {
	cases := []struct {
		kind, prompt, model string
		binary              string
		args                []string
	}{
		{"opencode", "p", "m", "opencode", []string{"-m", "m", "run", "p"}},
		{"", "p", "", "opencode", []string{"run", "p"}},
		{"claude", "p", "m", "claude", []string{
			"-p", "p", "--model", "m", "--permission-mode", "bypassPermissions", "--no-session-persistence",
		}},
		{"codex", "p", "", "codex", []string{"exec", "p", "--ephemeral"}},
		{"pi", "p", "m", "pi", []string{"-p", "p", "--model", "m", "--no-session"}},
		{"pi", "", "", "pi", []string{"--no-session"}},
		{"gemini", "p", "m", "gemini", []string{"run", "--prompt", "p", "--model", "m"}},
		{"copilot", "p", "", "copilot", []string{"run", "--prompt", "p"}},
		{"cursor", "p", "", "cursor", []string{"run", "--prompt", "p"}},
		{"cursor-agent", "p", "", "cursor", []string{"run", "--prompt", "p"}},
	}
	for _, tc := range cases {
		cmd, err := buildCommand(Request{AgentKind: tc.kind, Prompt: tc.prompt, Model: tc.model})
		if err != nil {
			t.Fatalf("%q: %v", tc.kind, err)
		}
		if cmd.Binary != tc.binary || strings.Join(cmd.Args, " ") != strings.Join(tc.args, " ") {
			t.Errorf("%q = %s %v, want %s %v", tc.kind, cmd.Binary, cmd.Args, tc.binary, tc.args)
		}
		if tc.binary != "opencode" && len(cmd.ExtraEnv) != 0 {
			t.Errorf("%q ExtraEnv = %v, want none", tc.kind, cmd.ExtraEnv)
		}
	}
}

func TestBuildCommand_ClaudeKeepsTheNamedSession(t *testing.T) {
	cmd, err := buildCommand(Request{AgentKind: "claude", Prompt: "p", SessionID: "0b9e5f5e-session"})
	if err != nil {
		t.Fatalf("buildCommand: %v", err)
	}
	want := "-p p --permission-mode bypassPermissions --session-id 0b9e5f5e-session"
	if got := strings.Join(cmd.Args, " "); got != want {
		t.Fatalf("args = %q, want %q", got, want)
	}
}

func TestBuildCommand_UnsupportedAgent(t *testing.T) {
	_, err := buildCommand(Request{AgentKind: "unknown-agent-xyz", Prompt: "prompt"})
	if err == nil || !strings.Contains(err.Error(), "unsupported agent kind") {
		t.Fatalf("err = %v, want unsupported agent kind", err)
	}
}

func TestBuildCommand_OpenCodeUsesThrowawayDB(t *testing.T) {
	cmd, err := buildCommand(Request{AgentKind: "opencode", Prompt: "summarize"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(cmd.ExtraEnv) != 1 || !strings.HasPrefix(cmd.ExtraEnv[0], "OPENCODE_DB=") {
		t.Fatalf("ExtraEnv = %v, want one OPENCODE_DB entry", cmd.ExtraEnv)
	}
	path := strings.TrimPrefix(cmd.ExtraEnv[0], "OPENCODE_DB=")
	if _, err := os.Stat(path); err != nil {
		t.Errorf("OPENCODE_DB temp file does not exist: %v", err)
	}
	_ = os.Remove(path)
}

// ── Resolve ─────────────────────────────────────────────────────

func TestResolve_BinaryNotFound_ReturnsError(t *testing.T) {
	// Provide an env with PATH pointing only to an empty directory so the
	// binary cannot be found regardless of host configuration.
	emptyDir := t.TempDir()
	env := []string{"PATH=" + emptyDir}

	_, err := Resolve(Request{AgentKind: "opencode", Prompt: "prompt"}, env)
	if err == nil {
		t.Fatal("expected error when binary not found in PATH")
	}
	if !strings.Contains(err.Error(), "agent binary not found in PATH") {
		t.Errorf("unexpected error message: %v", err)
	}
}

func TestResolve_BinaryFound_ReturnsAbsolutePath(t *testing.T) {
	// Place a fake executable in a temp dir and expose it via the env PATH.
	binDir := t.TempDir()
	fakeExe := filepath.Join(binDir, "opencode")
	if err := os.WriteFile(fakeExe, []byte("#!/bin/sh\necho ok"), 0o755); err != nil {
		t.Fatalf("write fake binary: %v", err)
	}

	env := []string{"PATH=" + binDir}
	cmd, err := Resolve(Request{AgentKind: "opencode", Prompt: "prompt"}, env)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !filepath.IsAbs(cmd.ResolvedBinary) {
		t.Errorf("ResolvedBinary must be absolute, got %q", cmd.ResolvedBinary)
	}
	if cmd.ResolvedBinary != fakeExe {
		t.Errorf("expected ResolvedBinary=%q, got %q", fakeExe, cmd.ResolvedBinary)
	}
}

func TestResolve_EnvPassedThrough(t *testing.T) {
	binDir := t.TempDir()
	fakeExe := filepath.Join(binDir, "opencode")
	if err := os.WriteFile(fakeExe, []byte("#!/bin/sh\necho ok"), 0o755); err != nil {
		t.Fatalf("write fake binary: %v", err)
	}

	env := []string{"PATH=" + binDir, "MY_VAR=hello"}
	cmd, err := Resolve(Request{AgentKind: "opencode", Prompt: "prompt"}, env)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	// The same env slice should be returned unchanged.
	if len(cmd.Env) != len(env) {
		t.Errorf("expected Env len %d, got %d", len(env), len(cmd.Env))
	}
	found := false
	for _, e := range cmd.Env {
		if e == "MY_VAR=hello" {
			found = true
		}
	}
	if !found {
		t.Error("env entry MY_VAR=hello should be present in Resolved.Env")
	}
}

func TestResolve_UnsupportedAgent_ReturnsError(t *testing.T) {
	env := []string{"PATH=/usr/bin"}
	_, err := Resolve(Request{AgentKind: "unknown-xyz", Prompt: "prompt"}, env)
	if err == nil {
		t.Fatal("expected error for unsupported agent kind")
	}
	if !strings.Contains(err.Error(), "unsupported agent kind") {
		t.Errorf("unexpected error message: %v", err)
	}
}

func TestResolve_ArgsPreserved(t *testing.T) {
	binDir := t.TempDir()
	fakeExe := filepath.Join(binDir, "opencode")
	if err := os.WriteFile(fakeExe, []byte("#!/bin/sh\necho ok"), 0o755); err != nil {
		t.Fatalf("write fake binary: %v", err)
	}

	env := []string{"PATH=" + binDir}
	cmd, err := Resolve(Request{AgentKind: "opencode", Prompt: "my prompt", Model: "gpt-4o"}, env)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	// Non-interactive opencode: ["run", "my prompt", "-m", "gpt-4o"] or similar.
	if len(cmd.Args) == 0 {
		t.Error("expected non-empty args")
	}
	argsStr := strings.Join(cmd.Args, " ")
	if !strings.Contains(argsStr, "my prompt") {
		t.Errorf("expected prompt in args, got %v", cmd.Args)
	}
}
