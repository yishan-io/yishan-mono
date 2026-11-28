package session

import (
	"context"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

const (
	defaultPageSize = 100
	maxPageSize     = 500
)

// ErrEntryNotFound is returned by Messages for a beforeEntryID that is not a
// transcript message of the session's branch.
var ErrEntryNotFound = errors.New("ys session: entry not found")

// Messages returns up to limit transcript messages of the current branch that
// come before beforeEntryID (the newest ones when it is empty). It reads only
// the entries of the page. History messages use their entry id as MessageID.
func (s *Session) Messages(ctx context.Context, beforeEntryID string, limit int) (conversation.MessagePage, error) {
	if err := s.checkOpen(); err != nil {
		return conversation.MessagePage{}, err
	}
	if limit <= 0 {
		limit = defaultPageSize
	}
	limit = min(limit, maxPageSize)
	ids, err := s.transcriptIDs(beforeEntryID)
	if err != nil {
		return conversation.MessagePage{}, err
	}
	start := max(0, len(ids)-limit)
	entries, err := s.inner.SessionManager().ReadEntries(ctx, ids[start:])
	if err != nil {
		return conversation.MessagePage{}, fmt.Errorf("read transcript entries: %w", err)
	}
	page := conversation.MessagePage{Messages: make([]conversation.Message, 0, len(entries)), HasMore: start > 0}
	for _, entry := range entries {
		if message, ok := conversation.MessageFromEntry(entry.Raw()); ok {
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
		if conversation.IsTranscriptEntry(ref.Type) {
			ids = append(ids, ref.ID)
		}
	}
	if beforeEntryID != "" {
		return nil, ErrEntryNotFound
	}
	return ids, nil
}
