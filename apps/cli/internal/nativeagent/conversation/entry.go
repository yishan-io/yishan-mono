package conversation

import (
	"encoding/json"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
)

// transcriptEntryTypes are the stored entries that render as transcript messages.
var transcriptEntryTypes = map[string]bool{"message": true, "custom_message": true, "compaction": true}

// IsTranscriptEntry reports whether a stored entry of entryType renders as a
// transcript message.
func IsTranscriptEntry(entryType string) bool { return transcriptEntryTypes[entryType] }

// EntryHoldsMessage reports whether a stored entry of entryType (and, for a
// message entry, entryRole) is how a message of role is stored: a message
// entry of the same role, or the custom_message or compaction entry that
// custom and compaction-summary messages are stored as.
func EntryHoldsMessage(entryType, entryRole string, role Role) bool {
	return (entryType == "message" && entryRole == string(role)) ||
		(entryType == "custom_message" && role == RoleCustom) ||
		(entryType == "compaction" && role == RoleCompactionSummary)
}

// MessagePage is a page of the transcript, oldest first.
type MessagePage struct {
	Messages []Message
	HasMore  bool // older messages exist before this page
}

// CompactionResult is what a compaction produced.
type CompactionResult struct {
	Summary          string
	FirstKeptEntryID string
	TokensBefore     int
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

// MessageFromEntry maps a stored transcript entry. History messages use
// their entry id as MessageID.
func MessageFromEntry(raw json.RawMessage) (Message, bool) {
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
		if message, ok = ConvertMessage(stored); !ok {
			return Message{}, false
		}
	case "custom_message":
		message = Message{
			Role:       RoleCustom,
			CustomType: entry.CustomType,
			Display:    entry.Display,
			Content:    looseBlocks(entry.Content),
			Details:    entry.Details,
		}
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
