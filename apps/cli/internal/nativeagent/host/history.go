package host

import (
	"bufio"
	"cmp"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	// maxListedSessions caps ListSessions to the most recently modified files.
	maxListedSessions = 50
	// maxSummaryLines bounds how far a summary reads into a transcript. The
	// header, model and first user message come early; a rename written later
	// than this is not shown.
	maxSummaryLines = 200
	maxSummaryLine  = 1 << 20
	maxPreviewRunes = 200
)

// SessionSummary is one stored session in a cwd's history.
type SessionSummary struct {
	SessionID   string
	Timestamp   time.Time
	Name        string
	PreviewText string
	Model       string // provider/model of the latest model change read
	CWD         string
	Path        string
}

// ListSessions returns cwd's stored sessions, most recently modified first.
// Unreadable transcripts are skipped.
func (h *Host) ListSessions(cwd string) ([]SessionSummary, error) {
	dir := h.SessionDirFor(cwd)
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return []SessionSummary{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read session dir %q: %w", dir, err)
	}
	files := transcriptFilesByRecency(dir, entries)
	summaries := make([]SessionSummary, 0, len(files))
	for _, path := range files {
		if summary, ok := summarizeTranscript(path); ok {
			summaries = append(summaries, summary)
		}
	}
	return summaries, nil
}

func transcriptFilesByRecency(dir string, entries []os.DirEntry) []string {
	type candidate struct {
		path     string
		modified time.Time
	}
	var candidates []candidate
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".jsonl") {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue // vanished or unreadable; it cannot be ranked
		}
		candidates = append(candidates, candidate{filepath.Join(dir, entry.Name()), info.ModTime()})
	}
	slices.SortFunc(candidates, func(a, b candidate) int {
		return cmp.Or(b.modified.Compare(a.modified), cmp.Compare(a.path, b.path))
	})
	paths := make([]string, 0, min(len(candidates), maxListedSessions))
	for _, c := range candidates[:min(len(candidates), maxListedSessions)] {
		paths = append(paths, c.path)
	}
	return paths
}

// transcriptLine is the subset of entry fields a summary reads.
type transcriptLine struct {
	Type      string `json:"type"`
	ID        string `json:"id"`
	Timestamp string `json:"timestamp"`
	CWD       string `json:"cwd"`
	Name      string `json:"name"`
	Provider  string `json:"provider"`
	ModelID   string `json:"modelId"`
	Message   *struct {
		Role    string          `json:"role"`
		Content json.RawMessage `json:"content"`
	} `json:"message"`
}

func summarizeTranscript(path string) (SessionSummary, bool) {
	file, err := os.Open(path)
	if err != nil {
		return SessionSummary{}, false
	}
	defer file.Close() // read-only
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 0, 64*1024), maxSummaryLine)
	summary := SessionSummary{Path: path}
	for lines := 0; lines < maxSummaryLines && scanner.Scan(); lines++ {
		var line transcriptLine
		if json.Unmarshal(scanner.Bytes(), &line) != nil {
			continue
		}
		summary.apply(line)
	}
	return summary, summary.SessionID != ""
}

func (s *SessionSummary) apply(line transcriptLine) {
	switch line.Type {
	case "session":
		s.SessionID, s.CWD = line.ID, line.CWD
		if parsed, err := time.Parse(time.RFC3339Nano, line.Timestamp); err == nil {
			s.Timestamp = parsed
		}
	case "session_info":
		s.Name = line.Name
	case "model_change":
		s.Model = line.Provider + "/" + line.ModelID
	case "message":
		if s.PreviewText == "" && line.Message != nil && line.Message.Role == "user" {
			s.PreviewText = previewOf(line.Message.Content)
		}
	}
}

// previewOf returns the first text of a user message's content, which is a
// string or a list of blocks, trimmed and shortened.
func previewOf(content json.RawMessage) string {
	var text string
	if json.Unmarshal(content, &text) != nil {
		var blocks []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		}
		if json.Unmarshal(content, &blocks) != nil {
			return ""
		}
		for _, block := range blocks {
			if block.Type == "text" && strings.TrimSpace(block.Text) != "" {
				text = block.Text
				break
			}
		}
	}
	text = strings.Join(strings.Fields(text), " ")
	if utf8.RuneCountInString(text) > maxPreviewRunes {
		text = string([]rune(text)[:maxPreviewRunes]) + "…"
	}
	return text
}
