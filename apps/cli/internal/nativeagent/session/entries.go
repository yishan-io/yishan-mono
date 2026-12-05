package session

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
)

// customEntryType is the stored type of the entries AppendEntry writes.
const customEntryType = "custom"

// Entry is one custom entry of the session's branch.
type Entry struct {
	ID        string
	Timestamp time.Time
	// Data is the JSON the entry was appended with.
	Data json.RawMessage
}

// storedCustomEntry is the stored record of a custom entry.
type storedCustomEntry struct {
	ID         string          `json:"id"`
	Timestamp  string          `json:"timestamp"`
	CustomType string          `json:"customType"`
	Data       json.RawMessage `json:"data"`
}

// AppendEntry records data, marshalled as JSON, as a custom entry of
// customType on the session's branch. The transcript keeps it; the model
// never sees it. It is safe while a turn runs.
func (s *Session) AppendEntry(customType string, data any) error {
	if err := s.checkOpen(); err != nil {
		return err
	}
	return guard("append entry", func() error {
		if _, err := s.inner.AppendCustomEntry(customType, data); err != nil {
			return fmt.Errorf("append %s entry: %w", customType, err)
		}
		return nil
	})
}

// Entries returns the branch's custom entries of customType, oldest first.
func (s *Session) Entries(ctx context.Context, customType string) ([]Entry, error) {
	if err := s.checkOpen(); err != nil {
		return nil, err
	}
	var ids []string
	for _, ref := range s.inner.SessionManager().BranchRefs() {
		if ref.Type == customEntryType {
			ids = append(ids, ref.ID)
		}
	}
	stored, err := s.inner.SessionManager().ReadEntries(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("read custom entries: %w", err)
	}
	var entries []Entry
	for _, raw := range stored {
		var entry storedCustomEntry
		if json.Unmarshal(raw.Raw(), &entry) != nil || entry.CustomType != customType {
			continue // another extension's entry, or one this version cannot read
		}
		timestamp, _ := time.Parse(time.RFC3339Nano, entry.Timestamp) // zero when malformed
		entries = append(entries, Entry{ID: entry.ID, Timestamp: timestamp, Data: entry.Data})
	}
	return entries, nil
}
