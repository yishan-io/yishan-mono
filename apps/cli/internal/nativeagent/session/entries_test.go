package session

import (
	"encoding/json"
	"errors"
	"testing"
)

type note struct {
	N int `json:"n"`
}

func notes(t *testing.T, s *Session, customType string) []int {
	t.Helper()
	entries, err := s.Entries(t.Context(), customType)
	mustNoErr(t, err)
	var got []int
	for _, entry := range entries {
		var data note
		mustNoErr(t, json.Unmarshal(entry.Data, &data))
		if entry.ID == "" || entry.Timestamp.IsZero() {
			t.Fatalf("entry without identity: %+v", entry)
		}
		got = append(got, data.N)
	}
	return got
}

func TestEntriesArePersistedAndHiddenFromTheTranscript(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "entries")
	first := f.open(t, "e", cwd, f.fauxModel(t, 0, reply("ok")))
	// Before the first message the transcript file does not exist yet.
	mustNoErr(t, first.AppendEntry("note", note{1}))
	promptAndWait(t, first, "hello")
	mustNoErr(t, first.AppendEntry("other", note{9}))
	mustNoErr(t, first.AppendEntry("note", note{2}))
	if got := notes(t, first, "note"); len(got) != 2 || got[0] != 1 || got[1] != 2 {
		t.Fatalf("notes = %v, want [1 2]", got)
	}
	page, err := first.Messages(t.Context(), "", 10)
	mustNoErr(t, err)
	if len(page.Messages) != 2 {
		t.Fatalf("transcript has %d messages, want only the prompt and the reply", len(page.Messages))
	}
	first.Stop()

	resumed := f.open(t, "e", cwd, f.fauxModel(t, 0))
	defer resumed.Stop()
	if got := notes(t, resumed, "note"); len(got) != 2 || got[0] != 1 || got[1] != 2 {
		t.Fatalf("notes after resume = %v, want [1 2]", got)
	}
	resumed.Stop()
	if err := resumed.AppendEntry("note", note{3}); !errors.Is(err, ErrSessionClosed) {
		t.Fatalf("append after stop err = %v, want ErrSessionClosed", err)
	}
}
