package persona

import (
	"strings"
	"testing"
)

func TestParseSections_empty(t *testing.T) {
	s := parseSections("")
	if len(s.CodeStyle) != 0 || len(s.WorkflowHabits) != 0 {
		t.Error("expected all empty sections for empty input")
	}
}

func TestParseSections_allSections(t *testing.T) {
	content := `# Developer Persona

_Last updated: 2026-06-19_

## Code Style

- Prefers strict TypeScript

## Workflow Habits

- Always runs typecheck before push

## Domain Expertise

- Go concurrency patterns

## Tool Preferences

- Uses bun over npm

## Communication Style

- Prefers terse responses
`
	s := parseSections(content)
	if len(s.CodeStyle) != 1 || s.CodeStyle[0] != "Prefers strict TypeScript" {
		t.Errorf("CodeStyle: got %v", s.CodeStyle)
	}
	if len(s.WorkflowHabits) != 1 || s.WorkflowHabits[0] != "Always runs typecheck before push" {
		t.Errorf("WorkflowHabits: got %v", s.WorkflowHabits)
	}
	if len(s.DomainExpertise) != 1 || s.DomainExpertise[0] != "Go concurrency patterns" {
		t.Errorf("DomainExpertise: got %v", s.DomainExpertise)
	}
	if len(s.ToolPreferences) != 1 || s.ToolPreferences[0] != "Uses bun over npm" {
		t.Errorf("ToolPreferences: got %v", s.ToolPreferences)
	}
	if len(s.CommunicationStyle) != 1 || s.CommunicationStyle[0] != "Prefers terse responses" {
		t.Errorf("CommunicationStyle: got %v", s.CommunicationStyle)
	}
}

func TestParseSections_multipleEntriesPerSection(t *testing.T) {
	content := `## Code Style

- Prefers strict TypeScript
- No trailing semicolons
- Uses Zod for validation
`
	s := parseSections(content)
	if len(s.CodeStyle) != 3 {
		t.Errorf("expected 3 CodeStyle entries, got %d: %v", len(s.CodeStyle), s.CodeStyle)
	}
}

// ── buildPersonaMarkdown ─────────────────────────────────────────────────────

func TestBuildMarkdown_roundTrip(t *testing.T) {
	original := sections{
		CodeStyle:      []string{"Prefers strict TypeScript"},
		WorkflowHabits: []string{"Always runs typecheck before push"},
	}
	markdown := buildMarkdown(original)
	parsed := parseSections(markdown)

	if len(parsed.CodeStyle) != 1 || parsed.CodeStyle[0] != original.CodeStyle[0] {
		t.Errorf("CodeStyle round-trip failed: got %v", parsed.CodeStyle)
	}
	if len(parsed.WorkflowHabits) != 1 || parsed.WorkflowHabits[0] != original.WorkflowHabits[0] {
		t.Errorf("WorkflowHabits round-trip failed: got %v", parsed.WorkflowHabits)
	}
	// Empty sections should still be present as headings.
	for _, heading := range []section{
		PersonaSectionCodeStyle, PersonaSectionWorkflowHabits,
		PersonaSectionDomainExpertise, PersonaSectionToolPreferences, PersonaSectionCommunication,
	} {
		if !strings.Contains(markdown, string(heading)) {
			t.Errorf("heading %q missing from markdown", heading)
		}
	}
}

func TestBuildMarkdown_allSectionsPresent_evenIfEmpty(t *testing.T) {
	md := buildMarkdown(sections{})
	for _, h := range []section{
		PersonaSectionCodeStyle, PersonaSectionWorkflowHabits,
		PersonaSectionDomainExpertise, PersonaSectionToolPreferences, PersonaSectionCommunication,
	} {
		if !strings.Contains(md, string(h)) {
			t.Errorf("empty persona markdown missing heading %q", h)
		}
	}
}

// ── mergePersonaSection ──────────────────────────────────────────────────────

func TestParseExtracted_valid(t *testing.T) {
	raw := `{"codeStyle":["Prefers strict TypeScript"],"workflowHabits":["Runs typecheck before push"],"domainExpertise":[],"toolPreferences":["Uses bun"],"communicationStyle":[]}`
	p, err := parseExtracted(raw)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(p.CodeStyle) != 1 || p.CodeStyle[0] != "Prefers strict TypeScript" {
		t.Errorf("CodeStyle: %v", p.CodeStyle)
	}
	if len(p.WorkflowHabits) != 1 {
		t.Errorf("WorkflowHabits: %v", p.WorkflowHabits)
	}
	if len(p.ToolPreferences) != 1 || p.ToolPreferences[0] != "Uses bun" {
		t.Errorf("ToolPreferences: %v", p.ToolPreferences)
	}
}

func TestParseExtracted_withFences(t *testing.T) {
	raw := "```json\n{\"codeStyle\":[\"Uses Zod\"]}\n```"
	p, err := parseExtracted(raw)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(p.CodeStyle) != 1 || p.CodeStyle[0] != "Uses Zod" {
		t.Errorf("CodeStyle: %v", p.CodeStyle)
	}
}

func TestParseExtracted_invalid(t *testing.T) {
	_, err := parseExtracted("not json at all")
	if err == nil {
		t.Error("expected error for invalid JSON")
	}
}
