package legacy

import (
	"testing"

	"yishan/apps/cli/internal/memory/entry"
)

const projectSample = `# Project Memory

_Last updated: 2026-12-02_

## Decisions

- 2026-12-01 — Move persistence into workspace/store. Why: keep it with the domain.
- 2026-12-02 - Daemon composition is layered.

## Locked Decisions

- Keep one daemon per profile.

## Durable Discoveries

- [Invariant] 2026-12-01 — PiG imports stay in internal/nativeagent.
- [Known Gap] Bootstrap cleanup is incomplete.
  It was left unchanged on purpose.

## Open Questions

- 2026-11-30 — Should org memory be shared?
-
`

func TestParseProject_ReadsEveryBullet(t *testing.T) {
	facts := ParseProject([]byte(projectSample))
	want := []Fact{
		{Type: entry.TypeDecision, Section: "Decisions", Date: "2026-12-01",
			Title: "Move persistence into workspace/store.",
			Body:  "Move persistence into workspace/store. Why: keep it with the domain."},
		{Type: entry.TypeDecision, Section: "Decisions", Date: "2026-12-02",
			Title: "Daemon composition is layered.", Body: "Daemon composition is layered."},
		{Type: entry.TypeDecision, Section: "Locked Decisions",
			Title: "Keep one daemon per profile.", Body: "Keep one daemon per profile."},
		{Type: entry.TypeDiscovery, Section: "Durable Discoveries", Date: "2026-12-01",
			Title: "Invariant: PiG imports stay in internal/nativeagent.",
			Body:  "PiG imports stay in internal/nativeagent."},
		{Type: entry.TypeDiscovery, Section: "Durable Discoveries",
			Title: "Known Gap: Bootstrap cleanup is incomplete.",
			Body:  "Bootstrap cleanup is incomplete.\n  It was left unchanged on purpose."},
		{Type: entry.TypeDiscovery, Section: "Open Questions", Date: "2026-11-30",
			Title: "Open question: Should org memory be shared?", Body: "Should org memory be shared?"},
	}
	if len(facts) != len(want) {
		t.Fatalf("got %d facts: %+v", len(facts), facts)
	}
	for i := range want {
		if facts[i] != want[i] {
			t.Errorf("fact %d =\n%+v\nwant\n%+v", i, facts[i], want[i])
		}
	}
}

func TestParsePersona_MakesPreferences(t *testing.T) {
	facts := ParsePersona([]byte("# Developer Persona\r\n\r\n## Code Style\r\n\r\n- Prefers minimal SQL\r\n" +
		"\r\n## Communication Style\r\n\r\n- Replies in Chinese\r\n"))
	if len(facts) != 2 || facts[0].Type != entry.TypePreference || facts[0].Section != "Code Style" ||
		facts[1].Title != "Replies in Chinese" || facts[1].Date != "" {
		t.Fatalf("facts = %+v", facts)
	}
}
