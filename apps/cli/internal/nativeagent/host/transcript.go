package host

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
)

const (
	defaultPageSize = 100
	maxPageSize     = 500
)

// ErrEntryNotFound is returned by Messages for a beforeEntryID that is not a
// transcript message of the session's branch.
var ErrEntryNotFound = errors.New("ys session: entry not found")

// transcriptEntryTypes are the entries that render as transcript messages.
var transcriptEntryTypes = map[string]bool{"message": true, "custom_message": true, "compaction": true}

// MessagePage is a page of the transcript, oldest first.
type MessagePage struct {
	Messages []Message
	HasMore  bool // older messages exist before this page
}

// Messages returns up to limit transcript messages of the current branch that
// come before beforeEntryID (the newest ones when it is empty). It reads only
// the entries of the page. History messages use their entry id as MessageID.
func (s *Session) Messages(ctx context.Context, beforeEntryID string, limit int) (MessagePage, error) {
	if err := s.checkOpen(); err != nil {
		return MessagePage{}, err
	}
	if limit <= 0 {
		limit = defaultPageSize
	}
	limit = min(limit, maxPageSize)
	ids, err := s.transcriptIDs(beforeEntryID)
	if err != nil {
		return MessagePage{}, err
	}
	start := max(0, len(ids)-limit)
	entries, err := s.inner.SessionManager().ReadEntries(ctx, ids[start:])
	if err != nil {
		return MessagePage{}, fmt.Errorf("read transcript entries: %w", err)
	}
	page := MessagePage{Messages: make([]Message, 0, len(entries)), HasMore: start > 0}
	for _, entry := range entries {
		if message, ok := entryMessage(entry.Raw()); ok {
			page.Messages = append(page.Messages, message)
		}
	}
	return page, nil
}

// transcriptIDs lists the branch's transcript entry ids before beforeEntryID.
func (s *Session) transcriptIDs(beforeEntryID string) ([]string, error) {
	var ids []string
	for _, ref := range s.inner.SessionManager().BranchRefs() {
		if ref.ID == beforeEntryID && beforeEntryID != "" {
			return ids, nil
		}
		if transcriptEntryTypes[ref.Type] {
			ids = append(ids, ref.ID)
		}
	}
	if beforeEntryID != "" {
		return nil, ErrEntryNotFound
	}
	return ids, nil
}

// storedEntry is the subset of a transcript entry's record a message needs.
type storedEntry struct {
	Type         string          `json:"type"`
	ID           string          `json:"id"`
	Timestamp    string          `json:"timestamp"`
	Message      json.RawMessage `json:"message"`
	CustomType   string          `json:"customType"`
	Content      any             `json:"content"`
	Display      bool            `json:"display"`
	Details      any             `json:"details"`
	Summary      string          `json:"summary"`
	TokensBefore int             `json:"tokensBefore"`
}

func entryMessage(raw json.RawMessage) (Message, bool) {
	var entry storedEntry
	if json.Unmarshal(raw, &entry) != nil {
		return Message{}, false
	}
	var message Message
	switch entry.Type {
	case "message":
		var stored agent.AgentMessage
		if json.Unmarshal(entry.Message, &stored) != nil {
			return Message{}, false
		}
		var ok bool
		if message, ok = convertMessage(stored); !ok {
			return Message{}, false
		}
	case "custom_message":
		message = Message{Role: RoleCustom, CustomType: entry.CustomType, Display: entry.Display, Content: looseBlocks(entry.Content), Details: entry.Details}
	case "compaction":
		message = Message{Role: RoleCompactionSummary, Summary: entry.Summary, TokensBefore: entry.TokensBefore}
	default:
		return Message{}, false
	}
	message.MessageID, message.EntryID = entry.ID, entry.ID
	if message.Timestamp == 0 {
		if parsed, err := time.Parse(time.RFC3339Nano, entry.Timestamp); err == nil {
			message.Timestamp = parsed.UnixMilli()
		}
	}
	return message, true
}
