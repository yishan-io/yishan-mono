package terminal

import (
	"os"
	"os/exec"
	"sync/atomic"
	"testing"
	"time"
)

// addFakeRunningSession lists the test process as a running session, so the
// scan loop keeps running without starting a PTY.
func addFakeRunningSession(t *testing.T, m *Manager, id string) *session {
	t.Helper()
	proc, err := os.FindProcess(os.Getpid())
	if err != nil {
		t.Fatalf("find own process: %v", err)
	}
	s := &session{id: id, cmd: &exec.Cmd{Process: proc}}
	s.running.Store(true)
	m.mu.Lock()
	m.sessions[id] = s
	m.mu.Unlock()
	return s
}

func waitForPortScanLoopExit(t *testing.T, m *Manager) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		m.portLoopMu.Lock()
		running := m.portLoopRunning
		m.portLoopMu.Unlock()
		if !running {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("port scan loop did not exit after the last session stopped")
}

func TestPortsOfAProcessThatExitsOnItsOwnAreDropped(t *testing.T) {
	const deadPID, port = 424242, 5173
	m := NewManager()
	m.portLivenessInterval = 50 * time.Millisecond
	var alive atomic.Bool
	alive.Store(true)
	m.isProcessAlive = func(pid int) bool { return pid != deadPID || alive.Load() }
	events := make(chan []DetectedPort, 8)
	m.SetPortsChangedListener(func(ports []DetectedPort) { events <- ports })

	s := addFakeRunningSession(t, m, "s1")
	m.publishPortsIfChanged([]DetectedPort{{SessionID: "s1", PID: deadPID, Port: port}})
	<-events
	m.ensurePortScanLoop()

	alive.Store(false) // exits with no Ctrl+C, no session end and no output
	select {
	case ports := <-events:
		for _, p := range ports {
			if p.Port == port {
				t.Fatalf("port %d still published after its process exited: %+v", port, ports)
			}
		}
	case <-time.After(5 * time.Second):
		t.Fatal("no ports-changed event within 5s after the process exited")
	}

	s.running.Store(false)
	m.requestPortScanHint()
	waitForPortScanLoopExit(t, m)
}

func TestPortLivenessChecksNothingWhileNoPortsOrSwitchedOff(t *testing.T) {
	m := NewManager()
	var checks atomic.Int32
	m.isProcessAlive = func(int) bool { checks.Add(1); return false }

	if m.publishedPortOwnerGone() || checks.Load() != 0 {
		t.Fatalf("no ports published: checked %d processes, want none", checks.Load())
	}

	m.publishPortsIfChanged([]DetectedPort{{SessionID: "s", PID: 4242, Port: 3000}})
	m.SetPortScanEnabled(false)
	if m.publishedPortOwnerGone() || checks.Load() != 0 {
		t.Fatalf("switched off: checked %d processes, want none", checks.Load())
	}

	m.SetPortScanEnabled(true)
	if !m.publishedPortOwnerGone() {
		t.Fatal("switched on with a dead process: not reported gone")
	}

	m.publishPortsIfChanged(nil)
	checks.Store(0)
	if m.publishedPortOwnerGone() || checks.Load() != 0 {
		t.Fatalf("ports cleared: checked %d processes, want none", checks.Load())
	}
}

func TestProcessAlive(t *testing.T) {
	if !processAlive(os.Getpid()) {
		t.Error("own process reported dead")
	}
	cmd := exec.Command(os.Args[0], "-test.run=^$")
	if err := cmd.Run(); err != nil {
		t.Fatalf("run child: %v", err)
	}
	if processAlive(cmd.Process.Pid) {
		t.Errorf("exited child %d reported alive", cmd.Process.Pid)
	}
}
