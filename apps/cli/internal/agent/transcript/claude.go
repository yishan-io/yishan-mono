package transcript

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func (r *Reader) readClaudeSession(workspacePath string) (*Session, error) {
	roots, err := ClaudeRoots()
	if err != nil {
		return nil, err
	}

	files, err := ListSessionFiles(roots, ListOptions{Suffix: ".jsonl", Lenient: true})
	if err != nil {
		return nil, fmt.Errorf("walk claude transcripts: %w", err)
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("no claude transcript files found")
	}

	SortByModTime(files, true)
	jsonlFiles := FilePaths(files)

	// Try files newest-first; stop at first one that has messages for this workspace.
	for _, f := range jsonlFiles {
		session, err := readClaudeTranscript(f, workspacePath)
		if err != nil {
			continue
		}
		if len(session.Messages) > 0 {
			return session, nil
		}
	}

	return nil, fmt.Errorf("no claude session found for workspace %s", workspacePath)
}

func readClaudeTranscript(filePath string, workspacePath string) (*Session, error) {
	data, err := os.ReadFile(filePath)
	if err != nil {
		return nil, fmt.Errorf("read claude transcript %s: %w", filePath, err)
	}

	sessionID := strings.TrimSuffix(filepath.Base(filePath), ".jsonl")
	var messages []Message

	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}

		var record struct {
			Role      string `json:"role"`
			Content   string `json:"content"`
			Timestamp string `json:"timestamp"`
			CWD       string `json:"cwd"`
		}
		if err := json.Unmarshal([]byte(line), &record); err != nil {
			continue
		}

		// Filter by workspace if specified.
		if workspacePath != "" && record.CWD != "" {
			if !strings.HasPrefix(record.CWD, workspacePath) {
				continue
			}
		}

		if record.Role != "user" && record.Role != "assistant" {
			continue
		}
		if record.Content == "" {
			continue
		}

		ts, _ := time.Parse(time.RFC3339Nano, record.Timestamp)
		messages = append(messages, Message{
			Role:      record.Role,
			Content:   record.Content,
			Timestamp: ts,
		})
	}

	return &Session{SessionID: sessionID, Messages: messages}, nil
}

// readClaudeSessionsForDate returns all claude sessions whose messages fall on
// the given UTC date, scanning all .jsonl transcript files.
func (r *Reader) readClaudeSessionsForDate(date time.Time) ([]*Session, error) {
	roots, err := ClaudeRoots()
	if err != nil {
		return nil, err
	}

	files, err := ListSessionFiles(roots, ListOptions{Suffix: ".jsonl", Lenient: true})
	if err != nil {
		return nil, fmt.Errorf("walk claude transcripts: %w", err)
	}
	jsonlFiles := FilePaths(files)

	startMs, endMs := dayBoundsMs(date)
	startTime := time.UnixMilli(startMs).UTC()
	endTime := time.UnixMilli(endMs).UTC()

	var results []*Session
	for _, f := range jsonlFiles {
		session, err := readClaudeTranscriptForDateRange(f, startTime, endTime)
		if err != nil || len(session.Messages) == 0 {
			continue
		}
		if isSummarizeJobSession(session) {
			continue
		}
		results = append(results, session)
	}
	return results, nil
}

// readClaudeTranscriptForDateRange reads a claude .jsonl file and returns only
// messages whose timestamps fall within [start, end].
func readClaudeTranscriptForDateRange(filePath string, start, end time.Time) (*Session, error) {
	data, err := os.ReadFile(filePath)
	if err != nil {
		return nil, fmt.Errorf("read claude transcript %s: %w", filePath, err)
	}

	sessionID := strings.TrimSuffix(filepath.Base(filePath), ".jsonl")
	var messages []Message

	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}

		var record struct {
			Role      string `json:"role"`
			Content   string `json:"content"`
			Timestamp string `json:"timestamp"`
		}
		if err := json.Unmarshal([]byte(line), &record); err != nil {
			continue
		}

		ts, err := time.Parse(time.RFC3339Nano, record.Timestamp)
		if err != nil {
			continue
		}
		ts = ts.UTC()
		if ts.Before(start) || ts.After(end) {
			continue
		}
		if record.Role != "user" && record.Role != "assistant" {
			continue
		}
		if record.Content == "" {
			continue
		}
		messages = append(messages, Message{
			Role:      record.Role,
			Content:   record.Content,
			Timestamp: ts,
		})
	}

	return &Session{SessionID: sessionID, Messages: messages}, nil
}
