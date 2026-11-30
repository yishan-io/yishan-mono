package transcript

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

func (r *Reader) readClaudeSession(workspacePath string) (*Session, error) {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return nil, fmt.Errorf("resolve user home dir: %w", err)
	}

	roots := []string{
		filepath.Join(homeDir, ".claude", "projects"),
		filepath.Join(homeDir, ".claude", "transcripts"),
	}

	var jsonlFiles []string
	for _, root := range roots {
		err := filepath.WalkDir(root, func(path string, d os.DirEntry, walkErr error) error {
			if walkErr != nil {
				return nil
			}
			if !d.IsDir() && strings.HasSuffix(d.Name(), ".jsonl") {
				jsonlFiles = append(jsonlFiles, path)
			}
			return nil
		})
		if err != nil && !os.IsNotExist(err) {
			return nil, fmt.Errorf("walk claude transcripts %s: %w", root, err)
		}
	}

	if len(jsonlFiles) == 0 {
		return nil, fmt.Errorf("no claude transcript files found")
	}

	// Sort newest-first by mtime.
	sort.Slice(jsonlFiles, func(i, j int) bool {
		iInfo, iErr := os.Stat(jsonlFiles[i])
		jInfo, jErr := os.Stat(jsonlFiles[j])
		if iErr != nil || jErr != nil {
			return false
		}
		return iInfo.ModTime().After(jInfo.ModTime())
	})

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
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return nil, fmt.Errorf("resolve user home dir: %w", err)
	}

	roots := []string{
		filepath.Join(homeDir, ".claude", "projects"),
		filepath.Join(homeDir, ".claude", "transcripts"),
	}

	var jsonlFiles []string
	for _, root := range roots {
		err := filepath.WalkDir(root, func(path string, d os.DirEntry, walkErr error) error {
			if walkErr != nil {
				return nil
			}
			if !d.IsDir() && strings.HasSuffix(d.Name(), ".jsonl") {
				jsonlFiles = append(jsonlFiles, path)
			}
			return nil
		})
		if err != nil && !os.IsNotExist(err) {
			return nil, fmt.Errorf("walk claude transcripts %s: %w", root, err)
		}
	}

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
