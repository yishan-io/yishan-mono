package persona

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"yishan/apps/cli/internal/agent/transcript"
	"yishan/apps/cli/internal/memory/summarize"
)

func TestSummarize_UsesBuiltInPiAgent(t *testing.T) {
	homeDir := t.TempDir()
	if err := os.Setenv("HOME", homeDir); err != nil {
		t.Fatalf("Setenv HOME: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Unsetenv("HOME")
	})

	var gotAgentKind string
	var gotModel string
	ps := newSummarizer(
		summarize.Config{Enabled: true, Model: "openai/gpt-5"},
		func(_ context.Context, agentKind, model, prompt, workDir string) (string, error) {
			gotAgentKind = agentKind
			gotModel = model
			return `{"codeStyle":["Prefers strict TypeScript"],"workflowHabits":[],"domainExpertise":[],"toolPreferences":[],"communicationStyle":[]}`,
				nil
		},
	)

	result, err := ps.Summarize("opencode", []*transcript.Session{{
		Messages: []transcript.Message{{Role: "user", Content: "hello"}},
	}})
	if err != nil {
		t.Fatalf("SummarizeForPersona: %v", err)
	}
	if result.Skipped {
		t.Fatal("expected persona summarize run, got skipped")
	}
	if gotAgentKind != "pi" {
		t.Fatalf("agentKind = %q, want %q", gotAgentKind, "pi")
	}
	if gotModel != "openai/gpt-5" {
		t.Fatalf("model = %q, want %q", gotModel, "openai/gpt-5")
	}
	if _, err := os.Stat(filepath.Join(homeDir, ".yishan", "memory", "PERSONA.md")); err != nil {
		t.Fatalf("expected PERSONA.md written: %v", err)
	}
}
