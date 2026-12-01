package persona

import (
	"strings"
	"testing"
)

// ── trimPersonaToLimit ───────────────────────────────────────────────────────

func TestTrimToLimit_withinLimit(t *testing.T) {
	s := sections{CodeStyle: []string{"Strict TypeScript"}}
	md := buildMarkdown(s)
	result := trimToLimit(md, MaxChars)
	if result != md {
		t.Error("content within limit should be unchanged")
	}
}

func TestTrimToLimit_exceedsLimit(t *testing.T) {
	// Build a persona large enough to exceed MaxPersonaChars.
	longEntry := strings.Repeat("this is a very long preference entry that consumes many characters ", 5)
	s := sections{
		CommunicationStyle: make([]string, 0),
		ToolPreferences:    make([]string, 0),
		DomainExpertise:    make([]string, 0),
		WorkflowHabits:     make([]string, 0),
		CodeStyle:          make([]string, 0),
	}
	for range 20 {
		s.CommunicationStyle = append(s.CommunicationStyle, longEntry)
		s.ToolPreferences = append(s.ToolPreferences, longEntry)
	}
	md := buildMarkdown(s)
	if len(md) <= MaxChars {
		t.Skip("test setup didn't produce content over limit")
	}
	result := trimToLimit(md, MaxChars)
	if len(result) > MaxChars {
		t.Errorf("trimmed result still exceeds limit: %d > %d", len(result), MaxChars)
	}
}

// ── buildCombinedTranscript ──────────────────────────────────────────────────
