package run

import (
	"context"
	"errors"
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
	t.Setenv("YISHAN_HOME", "")

	wantAgentDir, err := home.ManagedPiAgentDir()
	if err != nil {
		t.Fatalf("ManagedPiAgentDir() error = %v", err)
	}

	// base represents the login-shell merged + PATH enriched env produced by
	// agentcmd.Resolve. The AWS_* entry stands in for provider creds
	// that MergeLoginShellEnv pulls from the user's shell profile; the env
	// construction must not drop them. Two stale PI_CODING_AGENT_DIR entries
	// model a shell profile exporting the var more than once.
	base := []string{
		"AWS_ACCESS_KEY_ID=test-key",
		"PATH=/usr/bin",
		home.PiAgentDirEnvKey + "=/stale/one",
		home.PiAgentDirEnvKey + "=/stale/two",
	}
	got, err := agentenv.Subprocess(base, "")
	if err != nil {
		t.Fatalf("BuildAgentSubprocessEnv() error = %v", err)
	}

	piDirCount := 0
	for _, entry := range got {
		if strings.HasPrefix(entry, home.PiAgentDirEnvKey+"=") {
			piDirCount++
			if entry != home.PiAgentDirEnvKey+"="+wantAgentDir {
				t.Fatalf("PI_CODING_AGENT_DIR entry = %q, want %q", entry, home.PiAgentDirEnvKey+"="+wantAgentDir)
			}
		}
	}
	if piDirCount != 1 {
		t.Fatalf("expected exactly 1 PI_CODING_AGENT_DIR entry, got %d (%v)", piDirCount, got)
	}

	if v := shellenv.ValueOrDefault(got, home.PiAgentDirEnvKey, ""); v != wantAgentDir {
		t.Fatalf("PI_CODING_AGENT_DIR = %q, want %q", v, wantAgentDir)
	}
	if v := shellenv.ValueOrDefault(got, "AWS_ACCESS_KEY_ID", ""); v != "test-key" {
		t.Fatalf("AWS_ACCESS_KEY_ID = %q, want preserved cred %q", v, "test-key")
	}
	if v := shellenv.ValueOrDefault(got, "PATH", ""); v != "/usr/bin" {
		t.Fatalf("PATH = %q, want %q", v, "/usr/bin")
	}
}

func TestRunnerSetsPiAgentDirOnSubprocess(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}

	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	markerPath := filepath.Join(homeDir, "pi-agent-dir.txt")
	installFakePiBinary(t, markerPath)
	t.Setenv("SHELL", "/bin/sh")

	out, err := (Runner{}).Run(context.Background(), "pi", "", "summarize", "")
	if err != nil {
		t.Fatalf("Run error = %v (output %q)", err, out)
	}

	wantAgentDir, err := home.ManagedPiAgentDir()
	if err != nil {
		t.Fatalf("ManagedPiAgentDir() error = %v", err)
	}
	if got := waitForFileContent(t, markerPath); got != wantAgentDir {
		t.Fatalf("PI_CODING_AGENT_DIR = %q, want %q", got, wantAgentDir)
	}
}

func TestScheduledRunnerSetsPiAgentDirOnSubprocess(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}

	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	markerPath := filepath.Join(homeDir, "pi-agent-dir.txt")
	installFakePiBinary(t, markerPath)
	t.Setenv("SHELL", "/bin/sh")

	out, err := (Runner{Scheduled: true, Timeout: 5 * time.Minute}).Run(context.Background(), "pi", "", "job", "")
	if err != nil {
		t.Fatalf("Run error = %v (output %q)", err, out)
	}

	wantAgentDir, err := home.ManagedPiAgentDir()
	if err != nil {
		t.Fatalf("ManagedPiAgentDir() error = %v", err)
	}
	if got := waitForFileContent(t, markerPath); got != wantAgentDir {
		t.Fatalf("PI_CODING_AGENT_DIR = %q, want %q", got, wantAgentDir)
	}
}

func TestRunnerFailedCommandIncludesStderr(t *testing.T) {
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

	_, err := (Runner{}).Run(context.Background(), "opencode", "", "prompt", "")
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
		home.PiAgentDirEnvKey, markerPath, markerPath, markerPath,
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
	t.Setenv("YISHAN_HOME", "")
	base := []string{"YISHAN_DAEMON_WS_URL=stale", "YISHAN_DAEMON_WS_URL=request"}

	env, err := agentenv.Subprocess(base, "ws://127.0.0.1:4312/ws")
	if err != nil {
		t.Fatalf("BuildAgentSubprocessEnv: %v", err)
	}
	assertSingleDaemonEndpoint(t, env, "ws://127.0.0.1:4312/ws")

	env, err = agentenv.Subprocess(base, "")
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

			runner := Runner{DaemonWSEndpoint: test.endpoint}
			_, err := runner.runResolved(context.Background(), agentcmd.Resolved{
				Spec:           agentcmd.Spec{ExtraEnv: []string{"YISHAN_DAEMON_WS_URL=command"}},
				ResolvedBinary: binaryPath,
				Env:            []string{"YISHAN_DAEMON_WS_URL=resolved"},
			}, "")
			if err != nil {
				t.Fatalf("runResolved: %v", err)
			}
			if got := waitForFileContent(t, markerPath); got != test.want {
				t.Fatalf("YISHAN_DAEMON_WS_URL = %q, want %q", got, test.want)
			}
		})
	}
}

func TestScheduledAgentEnvironmentOverridesDaemonWSURL(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	markerPath := installSchedulerPi(t)
	t.Setenv("YISHAN_DAEMON_WS_URL", "stale")

	runner := Runner{Scheduled: true, Timeout: 5 * time.Minute, DaemonWSEndpoint: "ws://127.0.0.1:4312/ws"}
	if _, err := runner.Run(context.Background(), "pi", "", "prompt", t.TempDir()); err != nil {
		t.Fatalf("runAgent: %v", err)
	}
	if got := waitForFileContent(t, markerPath); got != "ws://127.0.0.1:4312/ws" {
		t.Fatalf("YISHAN_DAEMON_WS_URL = %q, want authoritative endpoint", got)
	}
}

func TestScheduledAgentEnvironmentClearsUnavailableDaemonWSURL(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	markerPath := installSchedulerPi(t)
	t.Setenv("YISHAN_DAEMON_WS_URL", "stale")

	runner := Runner{Scheduled: true, Timeout: 5 * time.Minute}
	if _, err := runner.Run(context.Background(), "pi", "", "prompt", t.TempDir()); err != nil {
		t.Fatalf("runAgent: %v", err)
	}
	if got := waitForFileContent(t, markerPath); got != "" {
		t.Fatalf("YISHAN_DAEMON_WS_URL = %q, want empty neutralized value", got)
	}
}

func installSchedulerPi(t *testing.T) string {
	t.Helper()
	markerPath := filepath.Join(t.TempDir(), "daemon-endpoint.txt")
	binDir := t.TempDir()
	scriptPath := filepath.Join(binDir, "pi")
	script := "#!/bin/sh\nprintf '%s' \"$YISHAN_DAEMON_WS_URL\" " +
		"> " + markerPath + ".tmp && mv " + markerPath + ".tmp " + markerPath + "\n"
	if err := os.WriteFile(scriptPath, []byte(script), 0o755); err != nil {
		t.Fatalf("write fake pi binary: %v", err)
	}
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("SHELL", "/bin/sh")
	return markerPath
}

func TestRunAgent_StopsWhenContextIsCanceled(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	markerPath := installCancelableSchedulerPi(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	errorsCh := make(chan error, 1)
	runner := Runner{Scheduled: true, Timeout: 5 * time.Minute}
	workDir := t.TempDir()
	go func() {
		_, err := runner.Run(ctx, "pi", "", "prompt", workDir)
		errorsCh <- err
	}()
	_ = waitForFileContent(t, markerPath)
	cancel()

	select {
	case err := <-errorsCh:
		if !errors.Is(err, context.Canceled) {
			t.Fatalf("RunAgent error = %v, want context canceled", err)
		}
	case <-time.After(time.Second):
		t.Fatal("RunAgent did not stop after context cancellation")
	}
}

func TestRunnerOutputAndHookContext(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	cmd := agentcmd.Resolved{
		ResolvedBinary: "/bin/sh",
		Spec: agentcmd.Spec{
			Args:     []string{"-c", `printf '%s' "$YISHAN_WORKSPACE_ID"; printf 'diagnostic' >&2`},
			ExtraEnv: []string{"YISHAN_WORKSPACE_ID=extra"},
		},
		Env: []string{"YISHAN_WORKSPACE_ID=inherited"},
	}
	for _, test := range []struct {
		name string
		run  Runner
		want string
	}{
		{"summarizer", Runner{}, "extra"},
		{"scheduled", Runner{Scheduled: true, Timeout: time.Minute}, "\ndiagnostic"},
	} {
		t.Run(test.name, func(t *testing.T) {
			got, err := test.run.runResolved(context.Background(), cmd, t.TempDir())
			if err != nil || got != test.want {
				t.Fatalf("output = %q, error = %v; want %q", got, err, test.want)
			}
		})
	}
}

func installCancelableSchedulerPi(t *testing.T) string {
	t.Helper()
	markerPath := filepath.Join(t.TempDir(), "started")
	binDir := t.TempDir()
	scriptPath := filepath.Join(binDir, "pi")
	script := "#!/bin/sh\ntouch " + markerPath + "\nexec sleep 30\n"
	if err := os.WriteFile(scriptPath, []byte(script), 0o755); err != nil {
		t.Fatalf("write fake pi binary: %v", err)
	}
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("SHELL", "/bin/sh")
	return markerPath
}
