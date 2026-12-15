package points

import (
	"context"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/nativeagent/conversation"
)

// Roles of the turns the list is made from.
const (
	RoleUser      = "user"
	RoleAssistant = "assistant"
)

// Turn is one user or assistant message of a chat, as text: tool calls are
// named, tool output, thinking and compaction summaries are left out. ID is
// its transcript entry, which the desktop scrolls to.
type Turn struct {
	ID   string
	Role string
	Text string
}

// Transcripts reads chats.
type Transcripts interface {
	// Turns returns all turns of a chat, oldest first.
	Turns(ctx context.Context, chat Chat) ([]Turn, error)
	// ClaudePath returns the transcript file of a Claude chat in a workspace.
	ClaudePath(ctx context.Context, workspaceID, sessionID string) (string, error)
}

// ClaudeTurns reads a Claude Code transcript file. A Claude message written
// over several transcript lines is one turn, identified as the desktop shows
// it.
func ClaudeTurns(path string) ([]Turn, error) {
	messages, err := claudestream.ReadHistory(path)
	if err != nil {
		return nil, fmt.Errorf("read Claude transcript: %w", err)
	}
	turns := make([]Turn, 0, len(messages))
	for _, message := range messages {
		if turn, ok := turnOf(message); ok {
			turns = append(turns, turn)
		}
	}
	return turns, nil
}

func turnOf(message conversation.Message) (Turn, bool) {
	if message.Role != conversation.RoleUser && message.Role != conversation.RoleAssistant {
		return Turn{}, false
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
	id := message.EntryID
	if id == "" {
		id = message.MessageID
	}
	if len(parts) == 0 || id == "" {
		return Turn{}, false
	}
	return Turn{ID: id, Role: string(message.Role), Text: strings.Join(parts, "\n")}, true
}

// after returns the turns after the one with id mark; an empty or unknown
// mark returns them all.
func after(turns []Turn, mark string) []Turn {
	if mark == "" {
		return turns
	}
	for i, turn := range turns {
		if turn.ID == mark {
			return turns[i+1:]
		}
	}
	return turns
}

// userTurns counts the user's messages.
func userTurns(turns []Turn) int {
	count := 0
	for _, turn := range turns {
		if turn.Role == RoleUser {
			count++
		}
	}
	return count
}

// onlyToolCalls reports a turn that is nothing but tool calls.
func onlyToolCalls(turn Turn) bool {
	for _, line := range strings.Split(turn.Text, "\n") {
		if !strings.HasPrefix(line, "[tool ") {
			return false
		}
	}
	return true
}
