//go:build !windows

package terminal

import (
	"context"
	"os"
	"os/exec"
	"testing"
)

func TestSessionsOfProcessesNamesTheTerminalOfARunningProcess(t *testing.T) {
	m := NewManager()
	start := startTabSession(t, m)
	inTerminal := m.sessions[start.SessionID].cmd.Process.Pid
	ended := exec.Command("true")
	if err := ended.Run(); err != nil {
		t.Fatal(err)
	}

	found, err := m.SessionsOfProcesses(context.Background(), []int{inTerminal, os.Getpid(), ended.Process.Pid})
	if err != nil {
		t.Fatal(err)
	}
	if found[inTerminal] != start.SessionID {
		t.Errorf("process in the terminal = %q, want %q", found[inTerminal], start.SessionID)
	}
	if id, ok := found[os.Getpid()]; !ok || id != "" {
		t.Errorf("process outside = %q, %v; want running, in no terminal", id, ok)
	}
	if _, ok := found[ended.Process.Pid]; ok {
		t.Error("an ended process is listed as running")
	}
}
