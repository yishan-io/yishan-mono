package system

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	agentcmd "yishan/apps/cli/internal/agent/command"
	agentenv "yishan/apps/cli/internal/agent/env"
	"yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/platform/shellenv"
)

func TestBuildAgentFailureDetail(t *testing.T) {
	cases := []struct {
		name   string
		stdout string
		stderr string
		want   string
	}{
		{name: "stderr only", stderr: "boom", want: "stderr: boom"},
		{name: "stdout only", stdout: "partial output", want: "stdout: partial output"},
		{
			name:   "stdout and stderr",
			stdout: "partial output",
			stderr: "boom",
			want:   "stderr: boom; stdout: partial output",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := buildAgentFailureDetail(tc.stdout, tc.stderr)
			if got != tc.want {
				t.Fatalf("buildAgentFailureDetail() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestBuildAgentFailureDetail_TruncatesLongOutput(t *testing.T) {
	got := buildAgentFailureDetail("", strings.Repeat("x", maxAgentFailureDetailChars+100))
	if len(got) != maxAgentFailureDetailChars {
		t.Fatalf("expected truncated detail length %d, got %d", maxAgentFailureDetailChars, len(got))
	}
	if !strings.HasSuffix(got, "...") {
		t.Fatalf("expected truncated detail to end with ellipsis, got %q", got)
	}
}

func TestBuildAgentSubprocessEnv_SetsPiAgentDirAndPreservesEntries(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)

	wantAgentDir, err := home.ManagedPiAgentDir()
	if err != nil {
		t.Fatalf("ManagedPiAgentDir() error = %v", err)
	}

	// base represents the login-shell merged + PATH enriched env produced by
	// agentcmd.ResolveCommand. The AWS_* entry stands in for provider creds
	// that MergeLoginShellEnv pulls from the user's shell profile; the env
	// construction must not drop them. Two stale PI_CODING_AGENT_DIR entries
	// model a shell profile exporting the var more than once.
	base := []string{
		"AWS_ACCESS_KEY_ID=test-key",
		"PATH=/usr/bin",
		agentenv.PiAgentDirEnvKey + "=/stale/one",
		agentenv.PiAgentDirEnvKey + "=/stale/two",
	}
	got, err := agentenv.BuildAgentSubprocessEnv(base, "")
	if err != nil {
		t.Fatalf("BuildAgentSubprocessEnv() error = %v", err)
	}

	piDirCount := 0
	for _, entry := range got {
		if strings.HasPrefix(entry, agentenv.PiAgentDirEnvKey+"=") {
			piDirCount++
			if entry != agentenv.PiAgentDirEnvKey+"="+wantAgentDir {
				t.Fatalf("PI_CODING_AGENT_DIR entry = %q, want %q", entry, agentenv.PiAgentDirEnvKey+"="+wantAgentDir)
			}
		}
	}
	if piDirCount != 1 {
		t.Fatalf("expected exactly 1 PI_CODING_AGENT_DIR entry, got %d (%v)", piDirCount, got)
	}

	if v := shellenv.EnvValueOrDefault(got, agentenv.PiAgentDirEnvKey, ""); v != wantAgentDir {
		t.Fatalf("PI_CODING_AGENT_DIR = %q, want %q", v, wantAgentDir)
	}
	if v := shellenv.EnvValueOrDefault(got, "AWS_ACCESS_KEY_ID", ""); v != "test-key" {
		t.Fatalf("AWS_ACCESS_KEY_ID = %q, want preserved cred %q", v, "test-key")
	}
	if v := shellenv.EnvValueOrDefault(got, "PATH", ""); v != "/usr/bin" {
		t.Fatalf("PATH = %q, want %q", v, "/usr/bin")
	}
}

func TestBuildRunAgentFunc_SetsPiAgentDirOnSubprocess(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}

	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)

	markerPath := filepath.Join(homeDir, "pi-agent-dir.txt")
	installFakePiBinary(t, markerPath)
	t.Setenv("SHELL", "/bin/sh")

	out, err := BuildRunAgentFunc("")(context.Background(), "pi", "", "summarize", "")
	if err != nil {
		t.Fatalf("BuildRunAgentFunc() error = %v (output %q)", err, out)
	}

	wantAgentDir, err := home.ManagedPiAgentDir()
	if err != nil {
		t.Fatalf("ManagedPiAgentDir() error = %v", err)
	}
	if got := waitForFileContent(t, markerPath); got != wantAgentDir {
		t.Fatalf("PI_CODING_AGENT_DIR = %q, want %q", got, wantAgentDir)
	}
}

func TestRunAgent_SetsPiAgentDirOnSubprocess(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}

	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)

	markerPath := filepath.Join(homeDir, "pi-agent-dir.txt")
	installFakePiBinary(t, markerPath)
	t.Setenv("SHELL", "/bin/sh")

	out, err := BuildRunAgentFunc("")(context.Background(), "pi", "", "summarize", "")
	if err != nil {
		t.Fatalf("run agent error = %v (output %q)", err, out)
	}

	wantAgentDir, err := home.ManagedPiAgentDir()
	if err != nil {
		t.Fatalf("ManagedPiAgentDir() error = %v", err)
	}
	if got := waitForFileContent(t, markerPath); got != wantAgentDir {
		t.Fatalf("PI_CODING_AGENT_DIR = %q, want %q", got, wantAgentDir)
	}
}

func TestBuildRunAgentFunc_FailedCommandIncludesStderr(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}

	binDir := t.TempDir()
	scriptPath := filepath.Join(binDir, "opencode")
	script := "#!/bin/sh\necho 'simulated stderr failure' 1>&2\nexit 1\n"
	if err := os.WriteFile(scriptPath, []byte(script), 0o755); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("SHELL", "/bin/sh")

	_, err := BuildRunAgentFunc("")(context.Background(), "opencode", "", "prompt", "")
	if err == nil {
		t.Fatal("expected command failure")
	}
	if !strings.Contains(err.Error(), "simulated stderr failure") {
		t.Fatalf("expected stderr in error, got %q", err)
	}
	if !strings.Contains(err.Error(), "exit status 1") {
		t.Fatalf("expected exit status in error, got %q", err)
	}
}

func installFakePiBinary(t *testing.T, markerPath string) {
	t.Helper()
	binDir := t.TempDir()
	scriptPath := filepath.Join(binDir, "pi")
	script := fmt.Sprintf(
		"#!/bin/sh\nprintf '%%s' \"$%s\" > %q.tmp && mv %q.tmp %q\n",
		agentenv.PiAgentDirEnvKey, markerPath, markerPath, markerPath,
	)
	if err := os.WriteFile(scriptPath, []byte(script), 0o755); err != nil {
		t.Fatalf("write fake pi binary: %v", err)
	}
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
}

func waitForFileContent(t *testing.T, path string) string {
	t.Helper()
	// The fake binary writes the marker through a temp file and a rename, so
	// the file only becomes visible once it is complete; existence is enough
	// and an empty file is a real empty value.
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		content, err := os.ReadFile(path)
		if err == nil {
			return string(content)
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", path)
	return ""
}

func TestBuildAgentSubprocessEnv_OverridesAndClearsDaemonEndpoint(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	base := []string{"YISHAN_DAEMON_WS_URL=stale", "YISHAN_DAEMON_WS_URL=request"}

	env, err := agentenv.BuildAgentSubprocessEnv(base, "ws://127.0.0.1:4312/ws")
	if err != nil {
		t.Fatalf("BuildAgentSubprocessEnv: %v", err)
	}
	assertSingleDaemonEndpoint(t, env, "ws://127.0.0.1:4312/ws")

	env, err = agentenv.BuildAgentSubprocessEnv(base, "")
	if err != nil {
		t.Fatalf("BuildAgentSubprocessEnv: %v", err)
	}
	assertSingleDaemonEndpoint(t, env, "")
}

func assertSingleDaemonEndpoint(t *testing.T, env []string, want string) {
	t.Helper()
	count := 0
	for _, entry := range env {
		if strings.HasPrefix(entry, "YISHAN_DAEMON_WS_URL=") {
			count++
			if entry != "YISHAN_DAEMON_WS_URL="+want {
				t.Fatalf("daemon endpoint entry = %q, want %q", entry, want)
			}
		}
	}
	if count != 1 {
		t.Fatalf("daemon endpoint entries = %d, want 1: %v", count, env)
	}
}

func TestRunResolvedAgentCommand_DaemonEndpointWinsAfterCommandExtraEnv(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}

	for _, test := range []struct {
		name     string
		endpoint string
		want     string
	}{
		{name: "overrides command extra env", endpoint: "ws://127.0.0.1:4312/ws", want: "ws://127.0.0.1:4312/ws"},
		{name: "clears command extra env when unavailable", endpoint: "", want: ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			markerPath := filepath.Join(t.TempDir(), "daemon-endpoint.txt")
			binaryPath := filepath.Join(t.TempDir(), "pi")
			script := fmt.Sprintf(
				"#!/bin/sh\nprintf '%%s' \"$YISHAN_DAEMON_WS_URL\" > %q.tmp && mv %q.tmp %q\n",
				markerPath, markerPath, markerPath,
			)
			if err := os.WriteFile(binaryPath, []byte(script), 0o755); err != nil {
				t.Fatalf("write fake pi binary: %v", err)
			}

			_, err := runResolvedAgentCommand(context.Background(), agentcmd.ResolvedCommand{
				Command:        agentcmd.Command{ExtraEnv: []string{"YISHAN_DAEMON_WS_URL=command"}},
				ResolvedBinary: binaryPath,
				Env:            []string{"YISHAN_DAEMON_WS_URL=resolved"},
			}, "", test.endpoint)
			if err != nil {
				t.Fatalf("runResolvedAgentCommand: %v", err)
			}
			if got := waitForFileContent(t, markerPath); got != test.want {
				t.Fatalf("YISHAN_DAEMON_WS_URL = %q, want %q", got, test.want)
			}
		})
	}
}
