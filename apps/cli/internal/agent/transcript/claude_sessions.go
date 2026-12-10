package transcript

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"unicode"
)

const (
	// claudeSessionScanLimit caps how many sessions a folder lists: recent.MaxLimit.
	claudeSessionScanLimit = 50
	// claudeHeadScanBytes caps the bytes read from a file's start to find its first prompt.
	claudeHeadScanBytes = 4 << 20
	// claudeTailScanBytes is the size of the file end read for the session's latest title.
	claudeTailScanBytes = 256 << 10
	// claudeProjectDirMaxLen is the length past which Claude Code shortens a project dir name.
	claudeProjectDirMaxLen = 200
	claudePreviewMaxRunes  = 200
)

// ClaudeYishanEntrypoint is the entrypoint Yishan's own Claude chats (mode B)
// run with. Their sessions are listed with the interactive ones.
const ClaudeYishanEntrypoint = "sdk-yishan"

// ClaudeSessionPath returns the transcript file of Claude Code session
// sessionID started in cwd, or "" when there is none.
func ClaudeSessionPath(cwd, sessionID string) (string, error) {
	if !isPlainSessionID(sessionID) {
		return "", nil
	}
	root, err := claudeProjectsRoot()
	if err != nil {
		return "", err
	}
	dirs, err := claudeProjectDirs(root, cwd)
	if err != nil {
		return "", err
	}
	for _, dir := range dirs {
		path := filepath.Join(dir, sessionID+".jsonl")
		if info, err := os.Stat(path); err == nil && info.Mode().IsRegular() {
			return path, nil
		}
	}
	return "", nil
}

// ClaudeSessionSummary is one interactive Claude Code session of a folder.
type ClaudeSessionSummary struct {
	SessionID string `json:"sessionId"`
	// Timestamp is the session file's last change, in Unix milliseconds.
	Timestamp int64 `json:"timestamp"`
	// Name is the title the user gave the session, else the one Claude Code generated.
	Name        string `json:"name,omitempty"`
	PreviewText string `json:"previewText,omitempty"`
	CWD         string `json:"cwd"`
}

// ListClaudeSessions lists the interactive Claude Code sessions started in cwd,
// and Yishan's own Claude chats, most recent first. Other non-interactive runs
// (`claude -p`, SDK) and empty sessions are left out. A folder Claude Code never ran in yields no sessions.
func ListClaudeSessions(cwd string) ([]ClaudeSessionSummary, error) {
	root, err := claudeProjectsRoot()
	if err != nil {
		return nil, err
	}
	dirs, err := claudeProjectDirs(root, cwd)
	if err != nil {
		return nil, err
	}
	files, err := ListSessionFiles(dirs, ListOptions{Suffix: ".jsonl", Lenient: true})
	if err != nil {
		return nil, fmt.Errorf("list claude sessions: %w", err)
	}
	SortByModTime(files, true)
	sessions := make([]ClaudeSessionSummary, 0, len(files))
	for _, file := range files {
		if len(sessions) >= claudeSessionScanLimit {
			break
		}
		if !isTopLevelSessionFile(file.Path, dirs) {
			continue
		}
		if summary, ok := readClaudeSessionSummary(file, cwd); ok {
			sessions = append(sessions, summary)
		}
	}
	return sessions, nil
}

func claudeProjectsRoot() (string, error) {
	roots, err := ClaudeRoots()
	if err != nil {
		return "", err
	}
	return roots[0], nil
}

// claudeProjectDirs returns the directories under root holding cwd's sessions.
// Claude Code names one after cwd with every non-alphanumeric character turned
// into '-', and shortens a long name by appending a hash to its first 200 bytes.
func claudeProjectDirs(root string, cwd string) ([]string, error) {
	name := claudeProjectDirName(cwd)
	if len(name) <= claudeProjectDirMaxLen {
		return []string{filepath.Join(root, name)}, nil
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		return nil, fmt.Errorf("read claude projects dir: %w", err)
	}
	prefix := name[:claudeProjectDirMaxLen] + "-"
	var dirs []string
	for _, entry := range entries {
		if entry.IsDir() && strings.HasPrefix(entry.Name(), prefix) {
			dirs = append(dirs, filepath.Join(root, entry.Name()))
		}
	}
	return dirs, nil
}

func claudeProjectDirName(cwd string) string {
	return strings.Map(func(r rune) rune {
		if r < unicode.MaxASCII && (unicode.IsLetter(r) || unicode.IsDigit(r)) {
			return r
		}
		return '-'
	}, filepath.Clean(cwd))
}

// isTopLevelSessionFile leaves out the subagent transcripts kept in a session's own folder.
func isTopLevelSessionFile(path string, dirs []string) bool {
	parent := filepath.Dir(path)
	for _, dir := range dirs {
		if parent == dir {
			return true
		}
	}
	return false
}

func readClaudeSessionSummary(file SessionFile, cwd string) (ClaudeSessionSummary, bool) {
	// The id goes into a `claude --resume` command line, so only plain ids are listed.
	sessionID := strings.TrimSuffix(filepath.Base(file.Path), ".jsonl")
	if !isPlainSessionID(sessionID) {
		return ClaudeSessionSummary{}, false
	}
	head, err := readClaudeSessionHead(file.Path)
	if err != nil || head.prompt == "" || head.cwd != filepath.Clean(cwd) || !head.interactive {
		return ClaudeSessionSummary{}, false
	}
	return ClaudeSessionSummary{
		SessionID:   sessionID,
		Timestamp:   file.ModTime.UnixMilli(),
		Name:        readClaudeSessionTitle(file.Path),
		PreviewText: head.prompt,
		CWD:         head.cwd,
	}, true
}

func isPlainSessionID(id string) bool {
	if id == "" {
		return false
	}
	for _, r := range id {
		if !(r < unicode.MaxASCII && (unicode.IsLetter(r) || unicode.IsDigit(r)) || r == '-') {
			return false
		}
	}
	return true
}

// claudeRecord holds the transcript record fields the session list reads.
type claudeRecord struct {
	Type        string          `json:"type"`
	CWD         string          `json:"cwd"`
	Entrypoint  string          `json:"entrypoint"`
	IsMeta      bool            `json:"isMeta"`
	IsSidechain bool            `json:"isSidechain"`
	Message     json.RawMessage `json:"message"`
	CustomTitle string          `json:"customTitle"`
	AITitle     string          `json:"aiTitle"`
}

type claudeSessionHead struct {
	cwd         string
	prompt      string
	interactive bool
}

// readClaudeSessionHead reads a session from its start up to its first typed prompt.
func readClaudeSessionHead(path string) (claudeSessionHead, error) {
	handle, err := os.Open(path)
	if err != nil {
		return claudeSessionHead{}, fmt.Errorf("open claude session %q: %w", path, err)
	}
	defer handle.Close()
	reader := bufio.NewReader(io.LimitReader(handle, claudeHeadScanBytes))
	var head claudeSessionHead
	for {
		line, readErr := reader.ReadBytes('\n')
		var record claudeRecord
		if bytes.Contains(line, []byte(`"type":"user"`)) && json.Unmarshal(line, &record) == nil {
			if prompt := typedPrompt(record); prompt != "" {
				head.cwd = filepath.Clean(record.CWD)
				head.prompt = prompt
				head.interactive = !strings.HasPrefix(record.Entrypoint, "sdk") ||
					record.Entrypoint == ClaudeYishanEntrypoint
				return head, nil
			}
		}
		if readErr != nil {
			return head, nil
		}
	}
}

// typedPrompt returns the text of a prompt the user typed, or "" for any other
// record: tool results, injected context and slash command echoes.
func typedPrompt(record claudeRecord) string {
	if record.Type != "user" || record.IsMeta || record.IsSidechain || record.CWD == "" {
		return ""
	}
	var message struct {
		Content json.RawMessage `json:"content"`
	}
	if json.Unmarshal(record.Message, &message) != nil {
		return ""
	}
	text := strings.TrimSpace(messageText(message.Content))
	if text == "" || strings.HasPrefix(text, "<") {
		return ""
	}
	return truncateRunes(text, claudePreviewMaxRunes)
}

// messageText returns a message's plain text content, or "" when it carries a tool result.
func messageText(content json.RawMessage) string {
	var text string
	if json.Unmarshal(content, &text) == nil {
		return text
	}
	var blocks []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if json.Unmarshal(content, &blocks) != nil {
		return ""
	}
	var parts []string
	for _, block := range blocks {
		switch block.Type {
		case "tool_result":
			return ""
		case "text":
			parts = append(parts, block.Text)
		}
	}
	return strings.Join(parts, "\n")
}

// readClaudeSessionTitle returns the latest title near the end of a session
// file: the one the user set wins over the one Claude Code generated.
func readClaudeSessionTitle(path string) string {
	tail, err := readFileTail(path, claudeTailScanBytes)
	if err != nil {
		return ""
	}
	var custom, generated string
	for _, line := range bytes.Split(tail, []byte("\n")) {
		if !bytes.Contains(line, []byte(`-title"`)) {
			continue
		}
		var record claudeRecord
		if json.Unmarshal(line, &record) != nil {
			continue
		}
		switch {
		case record.Type == "custom-title" && record.CustomTitle != "":
			custom = record.CustomTitle
		case record.Type == "ai-title" && record.AITitle != "":
			generated = record.AITitle
		}
	}
	if custom != "" {
		return custom
	}
	return generated
}

func readFileTail(path string, size int64) ([]byte, error) {
	handle, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("open %q: %w", path, err)
	}
	defer handle.Close()
	info, err := handle.Stat()
	if err != nil {
		return nil, fmt.Errorf("stat %q: %w", path, err)
	}
	offset := max(info.Size()-size, 0)
	buf := make([]byte, info.Size()-offset)
	if _, err := handle.ReadAt(buf, offset); err != nil && !errors.Is(err, io.EOF) {
		return nil, fmt.Errorf("read %q: %w", path, err)
	}
	return buf, nil
}

func truncateRunes(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit])
}
