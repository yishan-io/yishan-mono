package nativeagent

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// TranscriptTurn is one user or assistant message of a stored session, as
// text: tool calls are named, tool results and images left out.
type TranscriptTurn struct {
	EntryID string
	Role    string
	Text    string
}

// TranscriptSince reads sessionID's stored transcript after the entry
// afterEntryID; an empty or unknown afterEntryID reads it all. It returns the
// turns and the id of the transcript's last entry, which is the next call's
// afterEntryID. A session with no transcript yet has no turns.
func (a *Agent) TranscriptSince(sessionID, afterEntryID string) ([]TranscriptTurn, string, error) {
	path, err := a.history.FindByID(sessionID)
	if err != nil || path == "" {
		return nil, afterEntryID, err
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, afterEntryID, fmt.Errorf("open session transcript: %w", err)
	}
	defer func() { _ = file.Close() }()
	entries, err := readEntries(bufio.NewReader(file))
	if err != nil {
		return nil, afterEntryID, err
	}
	start := 0
	for i, e := range entries {
		if e.id == afterEntryID {
			start = i + 1
		}
	}
	last := afterEntryID
	if len(entries) > 0 {
		last = entries[len(entries)-1].id
	}
	var turns []TranscriptTurn
	for _, e := range entries[start:] {
		if turn, ok := turnOf(e); ok {
			turns = append(turns, turn)
		}
	}
	return turns, last, nil
}

type storedLine struct {
	id  string
	raw json.RawMessage
}

func readEntries(reader *bufio.Reader) ([]storedLine, error) {
	var entries []storedLine
	for {
		line, err := reader.ReadBytes('\n')
		if trimmed := strings.TrimSpace(string(line)); trimmed != "" {
			var head struct {
				ID string `json:"id"`
			}
			if json.Unmarshal([]byte(trimmed), &head) == nil && head.ID != "" {
				entries = append(entries, storedLine{id: head.ID, raw: json.RawMessage(trimmed)})
			}
		}
		if errors.Is(err, io.EOF) {
			return entries, nil
		}
		if err != nil {
			return nil, fmt.Errorf("read session transcript: %w", err)
		}
	}
}

func turnOf(e storedLine) (TranscriptTurn, bool) {
	message, ok := conversation.MessageFromEntry(e.raw)
	if !ok || (message.Role != conversation.RoleUser && message.Role != conversation.RoleAssistant) {
		return TranscriptTurn{}, false
	}
	var parts []string
	for _, block := range message.Content {
		switch block.Kind {
		case conversation.BlockText:
			if text := strings.TrimSpace(block.Text); text != "" {
				parts = append(parts, text)
			}
		case conversation.BlockToolCall:
			parts = append(parts, "[tool "+block.Name+"]")
		}
	}
	if len(parts) == 0 {
		return TranscriptTurn{}, false
	}
	return TranscriptTurn{EntryID: e.id, Role: string(message.Role), Text: strings.Join(parts, "\n")}, true
}
