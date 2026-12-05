package delegation

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/session"
)

// memoryLog keeps custom entries the way a session does: marshalled as JSON,
// in append order, filtered by type when read.
type memoryLog struct {
	types   []string
	entries []session.Entry
	failing error
}

func (m *memoryLog) AppendEntry(customType string, data any) error {
	if m.failing != nil {
		return m.failing
	}
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	at := time.Date(2026, 12, 5, 10, 0, len(m.entries), 0, time.UTC)
	m.types = append(m.types, customType)
	m.entries = append(m.entries, session.Entry{ID: fmt.Sprint("e", len(m.entries)), Timestamp: at, Data: raw})
	return nil
}

func (m *memoryLog) Entries(_ context.Context, customType string) ([]session.Entry, error) {
	var out []session.Entry
	for i, entry := range m.entries {
		if m.types[i] == customType {
			out = append(out, entry)
		}
	}
	return out, nil
}

func mustRecord(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func start(runID string) Start {
	return Start{
		RunID: runID, ChildSessionID: "child-" + runID, Role: "explore", Prompt: "look at " + runID,
		Background: true, ToolCallID: "call-" + runID, CWD: "/work", WorkspaceID: "ws",
		Placement: PlacementInline, Relation: RelationOwned,
	}
}
