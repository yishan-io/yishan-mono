package terminal

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestSubmitToTabSendsToTheTabsRunningSession(t *testing.T) {
	m := NewManager()
	start, err := m.Start(context.Background(), t.TempDir(), StartRequest{
		WorkspaceID: "workspace-1", TabID: "tab-1", Command: "cat",
	})
	if err != nil {
		t.Fatalf("start terminal: %v", err)
	}
	t.Cleanup(func() { _, _ = m.Stop(context.Background(), StopRequest{SessionID: start.SessionID}) })

	for _, other := range [][2]string{{"workspace-2", "tab-1"}, {"workspace-1", "tab-2"}, {"workspace-1", ""}} {
		if outcome, err := m.SubmitToTab(other[0], other[1], "x"); outcome != SubmitNoSession || err != nil {
			t.Fatalf("SubmitToTab(%q, %q) = %v, %v; want no session", other[0], other[1], outcome, err)
		}
	}
	if outcome, err := m.SubmitToTab("workspace-1", "tab-1", "fix-the-checks"); outcome != SubmitSent || err != nil {
		t.Fatalf("SubmitToTab = %v, %v; want sent", outcome, err)
	}

	deadline := time.Now().Add(2 * time.Second)
	for {
		sub, err := m.Subscribe(SubscribeRequest{SessionID: start.SessionID})
		if err != nil {
			t.Fatalf("subscribe: %v", err)
		}
		if strings.Contains(string(sub.History), "fix-the-checks") {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("pasted text not echoed, history %q", sub.History)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func startTabSession(t *testing.T, m *Manager) StartResponse {
	t.Helper()
	start, err := m.Start(context.Background(), t.TempDir(), StartRequest{
		WorkspaceID: "workspace-1", TabID: "tab-1", Command: "cat",
	})
	if err != nil {
		t.Fatalf("start terminal: %v", err)
	}
	t.Cleanup(func() { _, _ = m.Stop(context.Background(), StopRequest{SessionID: start.SessionID}) })
	return start
}

func waitForHistory(t *testing.T, m *Manager, sessionID string, want string) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for {
		sub, err := m.Subscribe(SubscribeRequest{SessionID: sessionID})
		if err != nil {
			t.Fatalf("subscribe: %v", err)
		}
		if strings.Contains(string(sub.History), want) {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("%q not echoed, history %q", want, sub.History)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func TestSubmitToTabWaitsForTheAgentsTurnToEnd(t *testing.T) {
	m := NewManager()
	start := startTabSession(t, m)

	m.SetAgentTurnForTab("tab-1", AgentWorking)
	if outcome, _ := m.SubmitToTab("workspace-1", "tab-1", "queued-fix"); outcome != SubmitQueued {
		t.Fatalf("outcome = %v, want queued", outcome)
	}
	m.SetAgentTurnForTab("tab-1", AgentWaitingForUser)
	m.SetAgentTurnForTab("tab-1", AgentWorking)
	m.SetAgentTurnForTab("tab-1", AgentIdle)

	waitForHistory(t, m, start.SessionID, "queued-fix")
}

func TestSubmitToTabOnlyPastesOverUnsentText(t *testing.T) {
	m := NewManager()
	start := startTabSession(t, m)
	send := func(input string) {
		if _, err := m.Send(SendRequest{SessionID: start.SessionID, Input: input}); err != nil {
			t.Fatalf("send: %v", err)
		}
	}

	// Focus reports, query answers and arrows are not typing; sent text is gone.
	send("\x1b[I\x1b[12;1R\x1b]11;rgb:0000/0000/0000\x07\x1b[A")
	send("open a pull request\r")
	if outcome, _ := m.SubmitToTab("workspace-1", "tab-1", "sent-fix"); outcome != SubmitSent {
		t.Fatalf("outcome = %v, want sent", outcome)
	}

	send("half a line")
	if outcome, _ := m.SubmitToTab("workspace-1", "tab-1", "pasted-fix"); outcome != SubmitPasted {
		t.Fatalf("outcome = %v, want pasted", outcome)
	}

	// The agent's next turn took what was typed.
	m.SetAgentTurnForTab("tab-1", AgentWorking)
	m.SetAgentTurnForTab("tab-1", AgentIdle)
	if outcome, _ := m.SubmitToTab("workspace-1", "tab-1", "sent-again"); outcome != SubmitSent {
		t.Fatalf("outcome = %v, want sent", outcome)
	}
}

func TestListSessionsReportsTheAgentsTurn(t *testing.T) {
	m := NewManager()
	startTabSession(t, m)
	statusOf := func() string {
		sessions := m.ListSessions(ListSessionsRequest{})
		if len(sessions) != 1 {
			t.Fatalf("sessions = %+v", sessions)
		}
		return sessions[0].AgentStatus
	}

	if got := statusOf(); got != "" {
		t.Fatalf("without an agent: status %q, want none", got)
	}
	m.SetAgentKindForTab("tab-1", "claude")
	m.SetAgentTurnForTab("tab-1", AgentWaitingForUser)
	if got := statusOf(); got != "waiting" {
		t.Fatalf("waiting agent: status %q", got)
	}
	m.SetAgentTurnForTab("tab-1", AgentWorking)
	if got := statusOf(); got != "working" {
		t.Fatalf("working agent: status %q", got)
	}
}
