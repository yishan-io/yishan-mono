package sandbox

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

const testTag = tagPrefix + "0a1b-2c"

func logLine(t *testing.T, message string) []byte {
	t.Helper()
	raw, err := json.Marshal(map[string]any{"eventMessage": message, "processID": 0})
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestParseLogLine(t *testing.T) {
	cases := []struct {
		name, message string
		want          event
	}{
		{"blocked", "Sandbox: touch(12) deny(1) file-write-create /Users/me/a b/中\n" + testTag,
			event{testTag, "touch", "/Users/me/a b/中", true, 1}},
		{"recorded", "Sandbox: 2.1.346(12) allow file-write-data /Users/me/a\n" + testTag,
			event{testTag, "2.1.346", "/Users/me/a", false, 1}},
		{"repeats", "3 duplicate reports for Sandbox: sh(1) allow file-write* /a/b\n" + testTag,
			event{testTag, "sh", "/a/b", false, 3}},
		{"program with parentheses", "Sandbox: Helper (GPU)(7) deny(1) file-write-unlink /a/b(1) deny\n" + testTag,
			event{testTag, "Helper (GPU)", "/a/b(1) deny", true, 1}},
		{"path with a line break", "Sandbox: sh(1) allow file-write-create /a/b\nc\n" + testTag,
			event{testTag, "sh", "/a/b\nc", false, 1}},
		{"atomic write", "Sandbox: node(1) deny(1) file-write-create /a/b.ts.tmp.54982.797cea4ebf99\n" + testTag,
			event{testTag, "node", "/a/b.ts", true, 1}},
	}
	for _, tc := range cases {
		got, ok := parseLogLine(logLine(t, tc.message))
		if !ok || got != tc.want {
			t.Errorf("%s: got %+v, %v, want %+v", tc.name, got, ok, tc.want)
		}
	}
}

func TestParseLogLine_IgnoresOtherLines(t *testing.T) {
	for _, line := range []string{
		`Filtering the log data using "sender == \"Sandbox\""`, `{"count":4,"finished":1}`,
		string(logLine(t, "Sandbox: Slack(1) deny(1) system-info net.link.addr")),
		string(logLine(t, "Sandbox: sh(1) deny(1) file-write-create /a/b\nother")),
	} {
		if got, ok := parseLogLine([]byte(line)); ok {
			t.Errorf("%s: got %+v, want it ignored", line, got)
		}
	}
}

// memoryStore keeps the writes handed to Add.
type memoryStore struct{ writes []Write }

func (m *memoryStore) Add(_ context.Context, writes []Write) error {
	m.writes = append(m.writes, writes...)
	return nil
}

func (m *memoryStore) List(_ context.Context, params ListWritesParams) ([]Write, error) {
	var writes []Write
	for _, write := range m.writes {
		if params.SessionID == "" || write.SessionID == params.SessionID {
			writes = append(writes, write)
		}
	}
	return writes, nil
}

func (m *memoryStore) Clear(context.Context, string) error { m.writes = nil; return nil }

func (*memoryStore) Dismiss(context.Context, string, string) error { return nil }

func TestRecorder_GroupsEventsPerOwnerFolderAndProgram(t *testing.T) {
	store := &memoryStore{}
	r := newRecorder(store, nil)
	r.tags[testTag] = tracked{
		owner:    Owner{Kind: OwnerRun, SessionID: "s", ProjectID: "p", Title: "Nightly"},
		fileName: "2.1.346", programName: "claude",
	}
	for _, message := range []string{
		"Sandbox: 2.1.346(1) deny(1) file-write-create /x/a\n" + testTag,
		"2 duplicate reports for Sandbox: 2.1.346(1) deny(1) file-write-create /x/b\n" + testTag,
		"Sandbox: sh(2) deny(1) file-write-create /x/c\n" + testTag,
		"Sandbox: sh(2) deny(1) file-write-create /x/c\n" + tagPrefix + "ff", // another daemon's sandbox
	} {
		r.handle(logLine(t, message))
	}
	r.flush(t.Context())
	if len(store.writes) != 2 {
		t.Fatalf("got %+v, want one write per program", store.writes)
	}
	for _, write := range store.writes {
		if write.OwnerKind != OwnerRun || write.Title != "Nightly" || write.Folder != "/x" || !write.Blocked {
			t.Errorf("got %+v, want the run's blocked write in /x", write)
		}
		if write.Program == "claude" && (write.Count != 3 || write.Path != "/x/b") {
			t.Errorf("got %+v, want 3 writes, the last to /x/b", write)
		}
	}
}

func TestRecorder_TellsOncePerSessionWithBlockedWrites(t *testing.T) {
	var told []string
	r := newRecorder(&memoryStore{}, func(event WritesBlocked) { told = append(told, event.SessionID) })
	r.tags[testTag] = tracked{owner: Owner{Kind: OwnerChat, SessionID: "s"}}
	for _, message := range []string{
		"Sandbox: sh(2) deny(1) file-write-create /x/a\n" + testTag,
		"Sandbox: sh(2) deny(1) file-write-create /y/a\n" + testTag,
	} {
		r.handle(logLine(t, message))
	}
	r.flush(t.Context())
	r.tags[testTag] = tracked{owner: Owner{Kind: OwnerChat, SessionID: "recorded"}}
	r.handle(logLine(t, "Sandbox: sh(2) allow file-write-create /x/a\n"+testTag))
	r.flush(t.Context())
	if len(told) != 1 || told[0] != "s" {
		t.Fatalf("told %v, want only the session with blocked writes, once", told)
	}
}

func TestListWrites_SavesPendingEventsFirst(t *testing.T) {
	service := NewService(Deps{Store: &memoryStore{}})
	service.recorder.tags[testTag] = tracked{owner: Owner{Kind: OwnerChat, SessionID: "s"}}
	service.recorder.handle(logLine(t, "Sandbox: sh(2) allow file-write-create "+homeFolder()+"/.z\n"+testTag))
	result, err := service.ListWrites(t.Context(), ListWritesParams{})
	if err != nil || len(result.Writes) != 1 {
		t.Fatalf("got %+v, %v, want the pending write", result, err)
	}
	if result.Writes[0].CanAllow {
		t.Error("the home folder is offered as an allowed folder")
	}
}

func TestListWrites_WithoutAStore(t *testing.T) {
	_, err := NewService(Deps{}).ListWrites(t.Context(), ListWritesParams{})
	if err == nil || !strings.Contains(err.Error(), "not available") {
		t.Fatalf("err = %v, want unavailable", err)
	}
}
