package summarize

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/transcript"
	memoryfile "yishan/apps/cli/internal/memory/file"

	"yishan/apps/cli/internal/memory/index"
)

// BuiltInAgentKind is the fixed agent used for memory and persona summarization.
const BuiltInAgentKind = "pi"

// memorySection identifies a section heading in MEMORY.md.
type memorySection string

const (
	SectionLockedDecisions    memorySection = "## Decisions"
	SectionDurableDiscoveries memorySection = "## Durable Discoveries"
)

// extractedKnowledge is the structured memory the summarizer LLM extracts
// from a session transcript.
type extractedKnowledge struct {
	LockedDecisions    []string
	DurableDiscoveries []string
}

// SessionReader reads one session transcript for summarization.
type SessionReader interface {
	ReadRecentSession(agent string, workspacePath string) (*transcript.Session, error)
}

// Result is the outcome of one session summarization run.
type Result struct {
	WrittenPaths    []string
	Skipped         bool
	SourceAgent     string
	SummarizerAgent string
}

// SessionError wraps a summarization failure with the agent
// identities involved, so the facade can log them without re-parsing.
type SessionError struct {
	SourceAgent     string
	SummarizerAgent string
	Err             error
}

func (e *SessionError) Error() string {
	if e == nil || e.Err == nil {
		return ""
	}
	return e.Err.Error()
}

func (e *SessionError) Unwrap() error {
	if e == nil {
		return nil
	}
	return e.Err
}

// Summarizer extracts project memory from one session.
type Summarizer struct {
	enabled  bool
	model    string // optional model override
	runAgent RunAgentFunc
	dbReader SessionReader
}

// New creates a summarizer. If reader is nil, it reads local agent transcripts.
func New(cfg SummarizerConfig, runAgent RunAgentFunc, reader SessionReader) *Summarizer {
	if reader == nil {
		reader = transcript.NewReader()
	}
	return &Summarizer{
		enabled:  cfg.Enabled,
		model:    cfg.Model,
		runAgent: runAgent,
		dbReader: reader,
	}
}

func (s *Summarizer) Enabled() bool {
	return s.enabled && s.runAgent != nil
}

func (s *Summarizer) UpdateConfig(cfg SummarizerConfig) {
	s.enabled = cfg.Enabled
	s.model = cfg.Model
}

func (s *Summarizer) resolveSummarizeAgent() string {
	return BuiltInAgentKind
}

// SummarizeSession runs the full summarize pipeline for the given workspace.
// Skipped sessions are returned explicitly so callers can distinguish them
// from real summarize runs that wrote no files.
func (s *Summarizer) SummarizeSession(sessionAgent string, workspacePath string) (Result, error) {
	summarizeAgent := s.resolveSummarizeAgent()
	result := Result{
		Skipped:         true,
		SourceAgent:     sessionAgent,
		SummarizerAgent: summarizeAgent,
	}
	if !s.Enabled() {
		return result, nil
	}

	session, err := s.dbReader.ReadRecentSession(sessionAgent, workspacePath)
	if err != nil {
		log.Debug().Err(err).
			Str("sourceAgent", sessionAgent).
			Str("summarizerAgent", summarizeAgent).
			Msg("skip memory summarization: cannot read session")
		return result, nil
	}
	if len(session.Messages) == 0 {
		return result, nil
	}

	conversation := buildConversationText(session.Messages)

	contextRoot := index.ResolveContextRoot(workspacePath)
	var memoryPath string
	if contextRoot != "" {
		memoryPath = filepath.Join(contextRoot, "MEMORY.md")
	} else {
		memoryPath = filepath.Join(workspacePath, index.ContextDirectoryName, "MEMORY.md")
		contextRoot = filepath.Join(workspacePath, index.ContextDirectoryName)
	}

	existingContent := ""
	if data, err := os.ReadFile(memoryPath); err == nil {
		existingContent = string(data)
	}

	prompt := fmt.Sprintf(summarizationPrompt, existingContent, conversation)

	log.Info().
		Str("sourceAgent", sessionAgent).
		Str("summarizerAgent", summarizeAgent).
		Str("workspace", workspacePath).
		Int("messages", len(session.Messages)).
		Msg("starting memory summarization")

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	agentWorkDir := workspacePath
	if _, statErr := os.Stat(workspacePath); os.IsNotExist(statErr) {
		log.Debug().Str("workspace", workspacePath).
			Msg("worktree gone at summarize time; running agent without project CWD")
		agentWorkDir = ""
	}

	output, err := s.runAgent(ctx, summarizeAgent, s.model, prompt, agentWorkDir)
	if err != nil {
		return Result{}, &SessionError{
			SourceAgent:     sessionAgent,
			SummarizerAgent: summarizeAgent,
			Err:             fmt.Errorf("llm summarization via %s: %w", summarizeAgent, err),
		}
	}

	extracted, err := parseExtractedJSON(output)
	if err != nil {
		return Result{}, &SessionError{
			SourceAgent:     sessionAgent,
			SummarizerAgent: summarizeAgent,
			Err:             fmt.Errorf("parse summarization output: %w", err),
		}
	}

	writtenPaths, err := mergeAndWrite(memoryPath, existingContent, extracted, contextRoot)
	if err != nil {
		return Result{}, &SessionError{
			SourceAgent:     sessionAgent,
			SummarizerAgent: summarizeAgent,
			Err:             err,
		}
	}
	result.Skipped = false
	result.WrittenPaths = writtenPaths
	return result, nil
}
func buildConversationText(messages []transcript.Message) string {
	var buf strings.Builder
	recentMessages := messages
	if len(messages) > 40 {
		recentMessages = messages[len(messages)-40:]
	}
	for _, msg := range recentMessages {
		fmt.Fprintf(&buf, "**%s**: %s\n\n", msg.Role, msg.Content)
	}
	return buf.String()
}

const summarizationPrompt = `Summarize the following AI coding conversation for a developer's project memory file. ` +
	`Extract only durable, high-value context that will matter in future sessions. Skip greetings, small talk, ` +
	`active ` +
	`work status, and raw tool outputs.

Return ONLY valid JSON (no markdown fences, no other text):
{
  "lockedDecisions": ["YYYY-MM-DD — <decision>. Why: <reason>."],
  "durableDiscoveries": ["[Root Cause] YYYY-MM-DD — <durable discovery>", "[Invariant] YYYY-MM-DD — <durable ` +
	`discovery>"]
}

Rules:
- Each entry max 2 lines
- Omit sections with nothing to report (empty arrays)
- Do NOT repeat content already in the existing memory below
- Use normal English, not JSON-escaped newlines inside strings
- Do NOT emit a handoff, task log, status note, or active thread summary
- Durable discoveries must start with one label: [Root Cause], [Invariant], [Workflow Trap], [Env Trap], or [Test Trap]
- Only include a durable discovery if it would likely save future debugging time, prevent a wrong fix, or avoid a ` +
	`repeated workflow mistake
- If an error was encountered, include it only when it produced a durable root cause or workflow/test/environment trap

Existing memory content:
%s

Conversation:
%s`

func parseExtractedJSON(text string) (extractedKnowledge, error) {
	text = strings.TrimSpace(text)

	if idx := strings.Index(text, "{"); idx >= 0 {
		if endIdx := strings.LastIndex(text, "}"); endIdx > idx {
			text = text[idx : endIdx+1]
		}
	}

	var raw struct {
		LockedDecisions    []string `json:"lockedDecisions"`
		DurableDiscoveries []string `json:"durableDiscoveries"`
	}
	if err := json.Unmarshal([]byte(text), &raw); err != nil {
		return extractedKnowledge{}, fmt.Errorf("parse extracted json: %w (%s)", err, Truncate(text, 200))
	}

	return extractedKnowledge{
		LockedDecisions:    raw.LockedDecisions,
		DurableDiscoveries: raw.DurableDiscoveries,
	}, nil
}

// Truncate limits a string for an error message.
func Truncate(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen] + "..."
}

// mergeAndWrite merges extracted knowledge into MEMORY.md under the shared
// cross-process memory lock. The file is re-read inside the lock so a long
// summarization run cannot overwrite entries another writer stored meanwhile.
func mergeAndWrite(
	memoryPath string,
	existingContent string,
	extracted extractedKnowledge,
	contextRoot string,
) ([]string, error) {
	var writtenPaths []string
	err := memoryfile.WithMemoryLock(memoryPath, func() error {
		currentContent, err := readCurrentMemoryContent(memoryPath, existingContent)
		if err != nil {
			return err
		}
		paths, mergeErr := mergeContentAndWrite(memoryPath, currentContent, extracted, contextRoot)
		writtenPaths = paths
		return mergeErr
	})
	if err != nil {
		return nil, err
	}
	return writtenPaths, nil
}

// readCurrentMemoryContent prefers the on-disk content and falls back to the
// pre-run snapshot only when the file disappeared.
func readCurrentMemoryContent(memoryPath string, existingContent string) (string, error) {
	content, err := os.ReadFile(memoryPath)
	if errors.Is(err, os.ErrNotExist) {
		return existingContent, nil
	}
	if err != nil {
		return "", fmt.Errorf("read memory file: %w", err)
	}
	return string(content), nil
}

func mergeContentAndWrite(
	memoryPath string,
	existingContent string,
	extracted extractedKnowledge,
	contextRoot string,
) ([]string, error) {
	existing := parseMemorySections(existingContent)

	for _, d := range extracted.LockedDecisions {
		if !ContainsEntry(existing.LockedDecisions, d) {
			existing.LockedDecisions = append(existing.LockedDecisions, d)
		}
	}
	for _, discovery := range extracted.DurableDiscoveries {
		if !ContainsEntry(existing.DurableDiscoveries, discovery) {
			existing.DurableDiscoveries = append(existing.DurableDiscoveries, discovery)
		}
	}

	newContent := buildMemoryMarkdown(existing)

	if err := os.MkdirAll(filepath.Dir(memoryPath), 0o755); err != nil {
		return nil, fmt.Errorf("create memory dir: %w", err)
	}

	var writtenPaths []string

	budget := checkBudget(newContent, memoryPath, contextRoot)
	if budget.Exceeded {
		log.Warn().
			Str("path", memoryPath).
			Int("currentChars", budget.CurrentChars).
			Int("limit", budget.Limit).
			Msg("memory file exceeds budget, some entries will be moved to archive/")
		newContent = budget.TrimmedContent
		writtenPaths = append(writtenPaths, budget.OverflowPaths...)
	}

	if err := memoryfile.WriteMemoryFileAtomic(memoryPath, newContent); err != nil {
		return nil, err
	}
	writtenPaths = append(writtenPaths, memoryPath)

	return writtenPaths, nil
}

type memorySections struct {
	LockedDecisions    []string
	DurableDiscoveries []string
}

func parseMemorySections(content string) memorySections {
	sections := memorySections{}
	lines := strings.Split(content, "\n")

	var currentSection string

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(trimmed, string(SectionLockedDecisions)),
			strings.HasPrefix(trimmed, "## Locked Decisions"),
			strings.HasPrefix(trimmed, "## My Decisions"):
			currentSection = "decisions"
			continue
		case strings.HasPrefix(trimmed, string(SectionDurableDiscoveries)),
			strings.HasPrefix(trimmed, "## What I Learned"),
			strings.HasPrefix(trimmed, "## Errors"):
			currentSection = "discoveries"
			continue
		case strings.HasPrefix(trimmed, "## "):
			currentSection = ""
			continue
		}

		switch currentSection {
		case "decisions":
			sections.LockedDecisions = appendSectionLine(sections.LockedDecisions, trimmed)
		case "discoveries":
			sections.DurableDiscoveries = appendSectionLine(sections.DurableDiscoveries, trimmed)
		}
	}

	return sections
}

// appendSectionLine adds one bullet or continues the previous bullet, so a
// multi-line entry stored by another writer survives a summarization rebuild.
func appendSectionLine(entries []string, trimmed string) []string {
	if entry, ok := strings.CutPrefix(trimmed, "- "); ok {
		return append(entries, entry)
	}
	if trimmed == "" || len(entries) == 0 {
		return entries
	}
	entries[len(entries)-1] += "\n" + trimmed
	return entries
}

func buildMemoryMarkdown(sections memorySections) string {
	var buf strings.Builder
	buf.WriteString("# Project Memory\n\n")
	buf.WriteString("_Last updated: " + time.Now().UTC().Format("2006-01-02") + "_\n\n")

	buf.WriteString(string(SectionLockedDecisions) + "\n\n")
	for _, d := range sections.LockedDecisions {
		buf.WriteString("- " + d + "\n")
	}
	buf.WriteString("\n")

	buf.WriteString(string(SectionDurableDiscoveries) + "\n\n")
	for _, l := range sections.DurableDiscoveries {
		buf.WriteString("- " + l + "\n")
	}

	return buf.String()
}

// ContainsEntry reports whether an equivalent entry is already present.
func ContainsEntry(entries []string, entry string) bool {
	normalized := NormalizeEntry(entry)
	for _, e := range entries {
		existingNormalized := NormalizeEntry(e)
		if existingNormalized == normalized {
			return true
		}
		if strings.Contains(existingNormalized, normalized) || strings.Contains(normalized, existingNormalized) {
			return true
		}
	}
	return false
}

// NormalizeEntry prepares a memory entry for comparison.
func NormalizeEntry(entry string) string {
	replacer := strings.NewReplacer(
		"`", "",
		"\"", "",
		"'", "",
		".", " ",
		",", " ",
		":", " ",
		";", " ",
		"(", " ",
		")", " ",
	)
	return strings.Join(strings.Fields(strings.ToLower(strings.TrimSpace(replacer.Replace(entry)))), " ")
}
