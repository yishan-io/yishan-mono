package app

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/scheduledjob"
)

func TestScheduledAgents_FailsTheYishanAgentWhileItIsOff(t *testing.T) {
	agents := scheduledAgents{}
	_, err := agents.run(context.Background(), scheduledjob.AgentRequest{AgentKind: "ys", Prompt: "p"})
	if !errors.Is(err, scheduledjob.ErrAgentUnavailable) {
		t.Fatalf("err = %v, want ErrAgentUnavailable", err)
	}
}

func TestScheduledAgents_RunsClaudeUnderTheSessionItReports(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	binDir := t.TempDir()
	argsPath := filepath.Join(binDir, "args")
	script := "#!/bin/sh\nprintf '%s\\n' \"$@\" > '" + argsPath + "'\necho done\n"
	if err := os.WriteFile(filepath.Join(binDir, "claude"), []byte(script), 0o755); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("SHELL", "/bin/sh")

	agents := scheduledAgents{cli: agentrun.Runner{Scheduled: true}}
	ran, err := agents.run(context.Background(), scheduledjob.AgentRequest{
		AgentKind: "claude", Prompt: "check the build", ProjectPath: t.TempDir(),
	})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if ran.SessionID == "" || !strings.Contains(ran.Output, "done") {
		t.Fatalf("run = %+v, want a session and the output", ran)
	}
	args, err := os.ReadFile(argsPath)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	if !strings.Contains(string(args), "--session-id\n"+ran.SessionID+"\n") {
		t.Fatalf("args = %q, want --session-id %s", args, ran.SessionID)
	}
}
