package layout1

import "testing"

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

func TestParseProjectReadsEveryBullet(t *testing.T) {
	facts := parseProject([]byte(projectSample))
	want := []fact{
		{Type: typeDecision, Section: "Decisions", Date: "2026-12-01",
			Title: "Move persistence into workspace/store.",
			Body:  "Move persistence into workspace/store. Why: keep it with the domain."},
		{Type: typeDecision, Section: "Decisions", Date: "2026-12-02",
			Title: "Daemon composition is layered.", Body: "Daemon composition is layered."},
		{Type: typeDecision, Section: "Locked Decisions",
			Title: "Keep one daemon per profile.", Body: "Keep one daemon per profile."},
		{Type: typeDiscovery, Section: "Durable Discoveries", Date: "2026-12-01",
			Title: "Invariant: PiG imports stay in internal/nativeagent.",
			Body:  "PiG imports stay in internal/nativeagent."},
		{Type: typeDiscovery, Section: "Durable Discoveries",
			Title: "Known Gap: Bootstrap cleanup is incomplete.",
			Body:  "Bootstrap cleanup is incomplete.\n  It was left unchanged on purpose."},
		{Type: typeDiscovery, Section: "Open Questions", Date: "2026-11-30",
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

func TestParsePersonaMakesPreferences(t *testing.T) {
	facts := parsePersona([]byte("# Developer Persona\r\n\r\n## Code Style\r\n\r\n- Prefers minimal SQL\r\n" +
		"\r\n## Communication Style\r\n\r\n- Replies in Chinese\r\n"))
	if len(facts) != 2 || facts[0].Type != typePreference || facts[0].Section != "Code Style" ||
		facts[1].Title != "Replies in Chinese" || facts[1].Date != "" {
		t.Fatalf("facts = %+v", facts)
	}
}
