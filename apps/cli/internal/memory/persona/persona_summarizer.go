package persona

import (
	"context"
	_ "embed"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/transcript"
	"yishan/apps/cli/internal/memory/summarize"
)

// personaSummarizeResult is returned by personaSummarizer.SummarizeForPersona.
type personaSummarizeResult struct {
	WrittenPath string
	Skipped     bool
}

// personaSummarizer extracts and merges developer persona from session
// transcripts. It is the LLM-backed half of the persona workflow; the daily
// batch orchestration (Service) lives in persona.go.
type personaSummarizer struct {
	model    string
	runAgent summarize.RunAgentFunc
}

// NewPersonaSummarizer creates a personaSummarizer. Persona extraction always
// runs; it only shares the model choice with the project-memory summarizer,
// whose on/off switch does not apply to it.
func NewPersonaSummarizer(cfg summarize.SummarizerConfig, runAgent summarize.RunAgentFunc) *personaSummarizer {
	return &personaSummarizer{
		model:    cfg.Model,
		runAgent: runAgent,
	}
}

// Enabled reports whether an agent runner is available.
func (p *personaSummarizer) Enabled() bool {
	return p.runAgent != nil
}

// UpdateConfig picks up a changed model; the summarizer's Enabled flag is ignored.
func (p *personaSummarizer) UpdateConfig(cfg summarize.SummarizerConfig) {
	p.model = cfg.Model
}

// maxPersonaSessions is the maximum number of sessions fed into a single
// persona extraction LLM call. With 30 messages per session and typical
// message lengths this keeps the prompt well within OS ARG_MAX and LLM
// context limits. The most recent sessions are used (best signal).
const maxPersonaSessions = 10

// SummarizeForPersona runs the persona extraction pipeline for the given source
// agent and set of session transcripts (typically all sessions from the previous day).
// It reads the existing PERSONA.md, extracts signals via the built-in Pi agent,
// merges them using replace-on-contradiction semantics, and writes the result back.
func (p *personaSummarizer) SummarizeForPersona(
	sourceAgent string,
	sessions []*transcript.Session,
) (personaSummarizeResult, error) {
	if !p.Enabled() {
		return personaSummarizeResult{Skipped: true}, nil
	}
	if len(sessions) == 0 {
		return personaSummarizeResult{Skipped: true}, nil
	}

	// Cap to the most recent sessions — use the tail since ReadSessionsForDate
	// returns sessions in ascending time order.
	if len(sessions) > maxPersonaSessions {
		sessions = sessions[len(sessions)-maxPersonaSessions:]
	}

	conversation := buildCombinedTranscript(sessions)
	if conversation == "" {
		return personaSummarizeResult{Skipped: true}, nil
	}

	targetPath, err := PersonaFilePath()
	if err != nil {
		return personaSummarizeResult{}, fmt.Errorf("resolve persona path: %w", err)
	}

	existingContent := ""
	if data, err := os.ReadFile(targetPath); err == nil {
		existingContent = string(data)
	}

	promptTemplate := strings.TrimSuffix(strings.ReplaceAll(personaExtractionPrompt, "\r\n", "\n"), "\n")
	prompt := fmt.Sprintf(promptTemplate, existingContent, conversation)

	log.Info().
		Str("sourceAgent", sourceAgent).
		Str("summarizerAgent", summarize.BuiltInAgentKind).
		Int("sessions", len(sessions)).
		Msg("starting persona extraction")

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	output, err := p.runAgent(ctx, summarize.BuiltInAgentKind, p.model, prompt, "")
	if err != nil {
		return personaSummarizeResult{}, fmt.Errorf(
			"llm persona extraction via %s: %w",
			summarize.BuiltInAgentKind,
			err,
		)
	}

	extracted, err := parseExtractedPersona(output)
	if err != nil {
		return personaSummarizeResult{}, fmt.Errorf("parse persona extraction output: %w", err)
	}

	existing := parsePersonaSections(existingContent)
	merged := mergePersona(existing, extracted)
	newContent := buildPersonaMarkdown(merged)

	// Enforce budget: trim oldest entries if over limit.
	if len(newContent) > MaxPersonaChars {
		newContent = trimPersonaToLimit(newContent, MaxPersonaChars)
	}

	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		return personaSummarizeResult{}, fmt.Errorf("create persona dir: %w", err)
	}
	if err := os.WriteFile(targetPath, []byte(newContent), 0o644); err != nil {
		return personaSummarizeResult{}, fmt.Errorf("write persona file: %w", err)
	}

	log.Info().Str("path", targetPath).Msg("persona updated")
	return personaSummarizeResult{WrittenPath: targetPath}, nil
}

// buildCombinedTranscript concatenates messages from multiple sessions.
// Sessions are separated by a marker line so the LLM can see session boundaries.
// Yishan-injected context blocks (persona, project memory, skill invocations) are
// stripped from user messages before concatenation so they don't pollute extraction.
func buildCombinedTranscript(sessions []*transcript.Session) string {
	var buf strings.Builder
	written := 0
	for _, s := range sessions {
		if len(s.Messages) == 0 {
			continue
		}
		if written > 0 {
			buf.WriteString("\n\n--- session boundary ---\n\n")
		}
		written++
		// Limit each session to the last 30 messages to stay within token budget.
		msgs := s.Messages
		if len(msgs) > 30 {
			msgs = msgs[len(msgs)-30:]
		}
		for _, msg := range msgs {
			content := msg.Content
			if msg.Role == "user" {
				content = stripYishanInjectedContent(content)
			}
			if strings.TrimSpace(content) == "" {
				continue
			}
			fmt.Fprintf(&buf, "**%s**: %s\n\n", msg.Role, content)
		}
	}
	return buf.String()
}

// yishanInjectedPrefixes are markers for content injected by Yishan's plugin or
// skill commands that are not genuine user intent and must not influence persona.
// They appear prepended to user messages (plugin) or as standalone user messages
// (slash command expansions).
var yishanInjectedPrefixes = []string{
	// Plugin-injected persona block
	"## Developer Persona (.yishan/memory/PERSONA.md)",
	// Plugin-injected project context block
	"## Personal Project Context (.my-context/)",
	// Skill slash command expansions — either the legacy path-based form or the
	// current path-free command marker.
	"YISHAN_COMMAND:",
	"Read ~/.config/opencode/skills/",
	"Read ~/.claude/skills/",
	"Read ~/.agents/skills/",
}

// stripYishanInjectedContent removes Yishan-injected blocks from a user message,
// returning only the genuine user-authored content.
//
// Two cases:
//  1. The entire message is a skill invocation (starts with an injected prefix) →
//     return empty string so the message is dropped entirely.
//  2. The message has an injected block prepended before real user content →
//     find where the injected block ends and return only the tail.
//
// The plugin always prepends injected content as a leading text part, so the real
// user message follows after the last injected section.
func stripYishanInjectedContent(content string) string {
	trimmed := strings.TrimSpace(content)

	// Case 1: entire message is a skill invocation — drop it.
	for _, prefix := range yishanInjectedPrefixes {
		if strings.HasPrefix(trimmed, prefix) {
			// Check if there's genuine user content after the injected block.
			// Skill invocations contain no real user content; plugin-prepended blocks
			// are followed by the actual user prompt after a blank line separator.
			// Skill invocations don't have a trailing real message — they end with
			// the skill instructions. Plugin blocks end with "---" then user content.
			if sep := strings.Index(trimmed, "\n---\n"); sep >= 0 {
				// Plugin-prepended persona + context block: real content follows "---".
				tail := strings.TrimSpace(trimmed[sep+5:])
				if tail != "" {
					return tail
				}
			}
			// Pure skill invocation or empty tail — drop entirely.
			return ""
		}
	}
	return content
}

// personaExtractionPrompt is the LLM prompt used to extract persona signals from
// session transcripts. It uses a high-confidence bar and explicitly excludes
// project-specific knowledge and Yishan workflow noise.
//
// Format args: %s = existing persona content, %s = combined session transcript.
//
//go:embed extraction_prompt.md
var personaExtractionPrompt string
