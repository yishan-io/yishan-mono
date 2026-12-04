package extract

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// claudeLine is the part of a Claude Code transcript line the extractor reads.
type claudeLine struct {
	Type        string `json:"type"`
	UUID        string `json:"uuid"`
	IsMeta      bool   `json:"isMeta"`
	IsSidechain bool   `json:"isSidechain"`
	Message     struct {
		Content json.RawMessage `json:"content"`
	} `json:"message"`
}

type claudeBlock struct {
	Type string `json:"type"`
	Text string `json:"text"`
	Name string `json:"name"`
}

// ClaudeTranscriptAllowed reports whether path is a Claude Code transcript
// under homeDir: the only files a Claude job may read.
func ClaudeTranscriptAllowed(homeDir, path string) bool {
	root := filepath.Join(homeDir, ".claude", "projects") + string(filepath.Separator)
	clean := filepath.Clean(path)
	return homeDir != "" && filepath.IsAbs(path) && strings.HasPrefix(clean, root) &&
		strings.HasSuffix(clean, ".jsonl")
}

// readClaudeTranscript reads a Claude Code transcript after the line with the
// uuid after; an empty or unknown after reads it all. It returns the user and
// assistant turns of the main conversation and the uuid of the last line.
func readClaudeTranscript(path, after string) ([]Turn, string, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, after, fmt.Errorf("open Claude transcript: %w", err)
	}
	defer func() { _ = file.Close() }()
	var lines []claudeLine
	reader := bufio.NewReader(file)
	for {
		raw, err := reader.ReadBytes('\n')
		var line claudeLine
		if json.Unmarshal(raw, &line) == nil && line.UUID != "" {
			lines = append(lines, line)
		}
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, after, fmt.Errorf("read Claude transcript: %w", err)
		}
	}
	turns, last := claudeTurnsAfter(lines, after)
	return turns, last, nil
}

func claudeTurnsAfter(lines []claudeLine, after string) ([]Turn, string) {
	start := 0
	for i, line := range lines {
		if line.UUID == after {
			start = i + 1
		}
	}
	last := after
	if len(lines) > 0 {
		last = lines[len(lines)-1].UUID
	}
	var turns []Turn
	for _, line := range lines[start:] {
		if (line.Type != roleUser && line.Type != roleAssistant) || line.IsMeta || line.IsSidechain {
			continue
		}
		if text := claudeText(line.Message.Content); text != "" {
			turns = append(turns, Turn{ID: line.UUID, Role: line.Type, Text: text})
		}
	}
	return turns, last
}

// claudeText is a message's text with its tool calls named; tool results and
// thinking are left out.
func claudeText(content json.RawMessage) string {
	var text string
	if json.Unmarshal(content, &text) == nil {
		return strings.TrimSpace(text)
	}
	var blocks []claudeBlock
	if json.Unmarshal(content, &blocks) != nil {
		return ""
	}
	var parts []string
	for _, block := range blocks {
		switch block.Type {
		case "text":
			if trimmed := strings.TrimSpace(block.Text); trimmed != "" {
				parts = append(parts, trimmed)
			}
		case "tool_use":
			parts = append(parts, "[tool "+block.Name+"]")
		}
	}
	return strings.Join(parts, "\n")
}
