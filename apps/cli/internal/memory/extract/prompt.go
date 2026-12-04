package extract

import (
	"context"
	_ "embed"
	"fmt"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory"
)

// systemPrompt tells the model what is worth remembering and how to answer.
//
//go:embed prompt.md
var systemPrompt string

const (
	// maxChunkRunes bounds the conversation text of one request.
	maxChunkRunes = 40000
	// maxTurnRunes bounds one message within it; long pastes are cut.
	maxTurnRunes = 4000
	// maxCatalogRunes bounds the catalog of existing entries.
	maxCatalogRunes = 16000
	// minChunkRunes is the least text worth a request.
	minChunkRunes = 200
)

// targetsFor returns the scopes a job may write: its project, its org (the
// project's when the job names none) and, for a conversation, the user's.
func targetsFor(job Job) map[memory.Scope]memory.Target {
	targets := map[memory.Scope]memory.Target{}
	if job.ProjectID != "" {
		targets[memory.ScopeProject] = memory.Target{Scope: memory.ScopeProject, ProjectID: job.ProjectID,
			OrgID: job.OrgID}
	}
	if job.ProjectID != "" || job.OrgID != "" {
		targets[memory.ScopeOrg] = memory.Target{Scope: memory.ScopeOrg, ProjectID: job.ProjectID, OrgID: job.OrgID}
	}
	if job.Source == SourceYs || job.Source == SourceClaude {
		targets[memory.ScopeUser] = memory.Target{Scope: memory.ScopeUser}
	}
	return targets
}

// loadScopes lists the active entries of each target, as the catalog the
// model sees and the slugs operations may name. A scope that cannot be read
// is left out.
func loadScopes(ctx context.Context, mem Memory, job Job) (scopes, string) {
	sc := scopes{
		targets: map[memory.Scope]memory.Target{}, slugs: map[memory.Scope]map[string]bool{},
		actions: map[string]bool{actionCreate: true, actionUpdate: true}, limit: maxExtractOperations,
	}
	var catalog strings.Builder
	for _, scope := range []memory.Scope{memory.ScopeUser, memory.ScopeOrg, memory.ScopeProject} {
		target, ok := targetsFor(job)[scope]
		if !ok {
			continue
		}
		entries, err := mem.List(ctx, target, false)
		if err != nil {
			log.Debug().Err(err).Str("scope", string(scope)).Msg("memory extraction skips a scope")
			continue
		}
		sc.targets[scope], sc.slugs[scope] = target, map[string]bool{}
		for _, e := range entries {
			sc.slugs[scope][e.Slug] = true
			line := fmt.Sprintf("- scope=%s slug=%s type=%s: %s", scope, e.Slug, e.Type, e.Title)
			if gist := e.Gist(); gist != "" {
				line += " — " + gist
			}
			catalog.WriteString(truncate(line, 400) + "\n")
		}
	}
	return sc, truncate(catalog.String(), maxCatalogRunes)
}

// request is the user message of one extraction.
func request(sc scopes, catalog string, what string, text string) string {
	var b strings.Builder
	b.WriteString("Scopes you may write: ")
	names := make([]string, 0, len(sc.targets))
	for _, scope := range []memory.Scope{memory.ScopeProject, memory.ScopeOrg, memory.ScopeUser} {
		if _, ok := sc.targets[scope]; ok {
			names = append(names, string(scope))
		}
	}
	b.WriteString(strings.Join(names, ", ") + ".\n\n<existing_entries>\n")
	if strings.TrimSpace(catalog) == "" {
		catalog = "(none)\n"
	}
	b.WriteString(catalog + "</existing_entries>\n\n<" + what + ">\n" + text + "\n</" + what + ">\n")
	return b.String()
}

// Roles of turns: the engineer's, the agent's, and a task's outcome.
const (
	roleUser      = "user"
	roleAssistant = "assistant"
	roleOutcome   = "outcome"
	// roleNotes is archived memory notes being distilled.
	roleNotes = "notes"
)

// chunk is the text of consecutive turns and the id of the last one.
type chunk struct {
	text    string
	lastID  string
	hasUser bool
}

// chunks splits turns into texts of at most maxChunkRunes, oldest first. Each
// run of one speaker's messages gets one heading.
func chunks(turns []Turn) []chunk {
	var out []chunk
	var current chunk
	size, role := 0, ""
	for _, turn := range turns {
		part := truncate(strings.TrimSpace(turn.Text), maxTurnRunes) + "\n\n"
		if turn.Role != role || size == 0 { // consecutive messages of one speaker share a heading
			part = "### " + turn.Role + "\n" + part
		}
		runes := len([]rune(part))
		if size > 0 && size+runes > maxChunkRunes {
			out = append(out, current)
			current, size = chunk{}, 0
			part = "### " + turn.Role + "\n" + truncate(strings.TrimSpace(turn.Text), maxTurnRunes) + "\n\n"
			runes = len([]rune(part))
		}
		role = turn.Role
		current.text += part
		current.lastID = turn.ID
		current.hasUser = current.hasUser || turn.Role == roleUser || turn.Role == roleOutcome ||
			turn.Role == roleNotes
		size += runes
	}
	if size > 0 {
		out = append(out, current)
	}
	return out
}

// worthReading reports whether a chunk can hold anything to remember: it has
// the engineer's words (or a task's outcome) and some length.
func (c chunk) worthReading() bool {
	return c.hasUser && len([]rune(c.text)) >= minChunkRunes
}
