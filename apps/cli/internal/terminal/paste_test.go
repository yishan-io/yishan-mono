package terminal

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestPasteToTabPastesIntoTheTabsRunningSession(t *testing.T) {
	m := NewManager()
	start, err := m.Start(context.Background(), t.TempDir(), StartRequest{
		WorkspaceID: "workspace-1", TabID: "tab-1", Command: "cat",
	})
	if err != nil {
		t.Fatalf("start terminal: %v", err)
	}
	t.Cleanup(func() { _, _ = m.Stop(StopRequest{SessionID: start.SessionID}) })

	for _, other := range [][2]string{{"workspace-2", "tab-1"}, {"workspace-1", "tab-2"}, {"workspace-1", ""}} {
		if pasted, err := m.PasteToTab(other[0], other[1], "x"); pasted || err != nil {
			t.Fatalf("PasteToTab(%q, %q) = %v, %v; want no session", other[0], other[1], pasted, err)
		}
	}
	if pasted, err := m.PasteToTab("workspace-1", "tab-1", "fix-the-checks"); !pasted || err != nil {
		t.Fatalf("PasteToTab = %v, %v; want pasted", pasted, err)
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
