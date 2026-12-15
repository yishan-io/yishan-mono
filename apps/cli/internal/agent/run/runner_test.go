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
	"yishan/apps/cli/internal/sandbox"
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

	_, err := (Runner{}).Run(context.Background(), agentcmd.Request{AgentKind: "opencode", Prompt: "prompt"}, "")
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
	request := agentcmd.Request{AgentKind: "pi", Prompt: "prompt"}
	if _, err := runner.Run(context.Background(), request, t.TempDir()); err != nil {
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
	request := agentcmd.Request{AgentKind: "pi", Prompt: "prompt"}
	if _, err := runner.Run(context.Background(), request, t.TempDir()); err != nil {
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
		_, err := runner.Run(ctx, agentcmd.Request{AgentKind: "pi", Prompt: "prompt"}, workDir)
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

func TestScheduledRunListsTheFoldersItWasRefused(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	cmd := agentcmd.Resolved{ResolvedBinary: "/bin/sh", Spec: agentcmd.Spec{Args: []string{"-c", "printf done"}}}
	runner := Runner{Scheduled: true, Timeout: time.Minute, Prepare: func(
		context.Context, agentcmd.Resolved, string,
	) (sandbox.Command, error) {
		return sandbox.Command{
			Binary: cmd.ResolvedBinary, Args: cmd.Args,
			Blocked: func(context.Context) string { return "blocked:\n- /x (claude)" },
		}, nil
	}}
	got, err := runner.runResolved(t.Context(), cmd, t.TempDir())
	if want := "done\n\nblocked:\n- /x (claude)"; err != nil || got != want {
		t.Fatalf("output = %q, %v; want %q", got, err, want)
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
