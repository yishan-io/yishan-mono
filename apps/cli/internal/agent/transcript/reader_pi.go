package transcript

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
	"time"
)

const maxPiSessionScanLineBytes = 1024 * 1024

func (r *Reader) readPiSession(workspacePath string) (*Session, error) {
	managedRoot, standaloneRoot, err := PiSessionRoots()
	if err != nil {
		return nil, err
	}

	jsonlFiles, err := listPiTranscriptFiles([]string{managedRoot, standaloneRoot})
	if err != nil {
		return nil, err
	}
	if len(jsonlFiles) == 0 {
		return nil, fmt.Errorf("no pi session files found")
	}

	for _, jsonlFile := range jsonlFiles {
		session, err := readPiTranscript(jsonlFile, workspacePath)
		if err != nil {
			continue
		}
		if len(session.Messages) == 0 || isSummarizeJobSession(session) {
			continue
		}
		return session, nil
	}

	return nil, fmt.Errorf("no pi session found for workspace %s", workspacePath)
}

func listPiTranscriptFiles(roots []string) ([]string, error) {
	files, err := ListSessionFiles(roots, ListOptions{Suffix: ".jsonl"})
	if err != nil {
		return nil, err
	}
	SortByModTime(files, true)
	return FilePaths(files), nil
}

func readPiTranscript(filePath string, workspacePath string) (*Session, error) {
	sessionID := strings.TrimSuffix(filepath.Base(filePath), ".jsonl")
	sessionCWD := ""
	messages := make([]Message, 0, 32)

	err := ForEachLine(filePath, maxPiSessionScanLineBytes, func(raw []byte) error {
		line := strings.TrimSpace(string(raw))
		if line == "" {
			return nil
		}

		message, nextSessionID, nextCWD, ok := parsePiTranscriptLine(line)
		if nextSessionID != "" {
			sessionID = nextSessionID
		}
		if nextCWD != "" {
			sessionCWD = nextCWD
		}
		if ok {
			messages = append(messages, message)
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read pi session: %w", err)
	}

	if !piSessionMatchesWorkspace(sessionCWD, workspacePath) {
		return &Session{SessionID: sessionID}, nil
	}

	return &Session{SessionID: sessionID, Messages: messages}, nil
}

func parsePiTranscriptLine(line string) (Message, string, string, bool) {
	var top map[string]any
	if err := json.Unmarshal([]byte(line), &top); err != nil {
		return Message{}, "", "", false
	}

	switch strings.TrimSpace(getStringValue(top, "type")) {
	case "session":
		return Message{}, getStringValue(
				top,
				"id",
				"sessionId",
				"session_id",
			), cleanPiCWD(
				getStringValue(top, "cwd"),
			), false
	case "message":
		return parsePiTranscriptMessage(top)
	default:
		return Message{}, "", "", false
	}
}

func parsePiTranscriptMessage(top map[string]any) (Message, string, string, bool) {
	messageMap, ok := top["message"].(map[string]any)
	if !ok {
		return Message{}, "", "", false
	}

	role := strings.TrimSpace(getStringValue(messageMap, "role"))
	if role != "user" && role != "assistant" {
		return Message{}, "", cleanPiCWD(getStringValue(top, "cwd")), false
	}

	content := extractPiTranscriptText(messageMap["content"])
	if content == "" {
		return Message{}, "", cleanPiCWD(getStringValue(top, "cwd")), false
	}

	timestamp, _ := time.Parse(time.RFC3339Nano, getStringValue(top, "timestamp"))
	return Message{
		Role:      role,
		Content:   content,
		Timestamp: timestamp,
	}, "", cleanPiCWD(getStringValue(top, "cwd")), true
}

func extractPiTranscriptText(content any) string {
	switch typed := content.(type) {
	case string:
		return strings.TrimSpace(typed)
	case []any:
		parts := make([]string, 0, len(typed))
		for _, item := range typed {
			contentPart, ok := item.(map[string]any)
			if !ok {
				continue
			}
			if strings.TrimSpace(getStringValue(contentPart, "type")) != "text" {
				continue
			}
			text := strings.TrimSpace(getStringValue(contentPart, "text"))
			if text != "" {
				parts = append(parts, text)
			}
		}
		return strings.Join(parts, "\n\n")
	default:
		return ""
	}
}

func getStringValue(data map[string]any, keys ...string) string {
	for _, key := range keys {
		value, ok := data[key]
		if !ok {
			continue
		}
		text, ok := value.(string)
		if ok && strings.TrimSpace(text) != "" {
			return text
		}
	}
	return ""
}

func cleanPiCWD(cwd string) string {
	trimmed := strings.TrimSpace(cwd)
	if trimmed == "" {
		return ""
	}
	return filepath.Clean(trimmed)
}

func piSessionMatchesWorkspace(sessionCWD string, workspacePath string) bool {
	if strings.TrimSpace(workspacePath) == "" {
		return true
	}
	if strings.TrimSpace(sessionCWD) == "" {
		return false
	}
	cleanWorkspacePath := filepath.Clean(workspacePath)
	cleanSessionCWD := filepath.Clean(sessionCWD)
	return cleanSessionCWD == cleanWorkspacePath ||
		strings.HasPrefix(cleanSessionCWD, cleanWorkspacePath+string(filepath.Separator))
}
