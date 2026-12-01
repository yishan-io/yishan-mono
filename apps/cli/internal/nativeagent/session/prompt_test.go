package session

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
)

// promptRecorder is a faux response step that records the system prompt of
// every request and replies "ok".
type promptRecorder struct {
	mu      sync.Mutex
	prompts []string
}

func (r *promptRecorder) step() ai.FauxResponseStep {
	return ai.FauxFactoryStep(
		func(
			request ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model,
		) (ai.AssistantMessage, error) {
			r.mu.Lock()
			r.prompts = append(r.prompts, systemText(request))
			r.mu.Unlock()
			return ai.AssistantMessage{
				Content:    []ai.AssistantContentBlock{ai.TextContent{Text: "ok"}},
				StopReason: ai.StopReasonStop,
			}, nil
		},
	)
}

func (r *promptRecorder) all() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string(nil), r.prompts...)
}

func systemText(request ai.TranscriptContext) string {
	for _, message := range request.Messages() {
		system, ok := message.(ai.SystemMessage)
		if !ok {
			if pointer, isPointer := message.(*ai.SystemMessage); isPointer {
				system, ok = *pointer, true
			}
		}
		if !ok {
			continue
		}
		switch content := system.Content.(type) {
		case ai.SystemText:
			return string(content)
		case ai.SystemTextBlocks:
			var text strings.Builder
			for _, block := range content {
				text.WriteString(block.Text)
			}
			return text.String()
		}
	}
	return ""
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	mustNoErr(t, os.MkdirAll(filepath.Dir(path), 0o755))
	mustNoErr(t, os.WriteFile(path, []byte(content), 0o644))
}

func TestModelReceivesTheYishanSystemPrompt(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "prompted")
	writeFile(t, filepath.Join(cwd, "AGENTS.md"), "Always run make check.")
	for _, dir := range []string{f.deps.AgentDir, filepath.Join(cwd, ".pig")} {
		writeFile(t, filepath.Join(dir, "SYSTEM.md"), "SYSTEM-MARKER replaces everything")
		writeFile(t, filepath.Join(dir, "APPEND_SYSTEM.md"), "APPEND-MARKER")
	}
	recorder := &promptRecorder{}
	session := f.open(t, "prompted", cwd, f.fauxModel(t, 0, recorder.step(), recorder.step()))
	defer session.Stop()
	promptAndWait(t, session, "first")
	promptAndWait(t, session, "second")

	prompts := recorder.all()
	if len(prompts) != 2 {
		t.Fatalf("recorded %d requests, want 2", len(prompts))
	}
	got := prompts[0]
	if !strings.HasPrefix(got, "You are Yishan's coding agent") {
		t.Fatalf("prompt does not start with the Yishan identity:\n%.300s", got)
	}
	wantParts := []string{"<working_agreement>", "<tools>", "- bash:", "Always run make check.", "<cwd>\n" + cwd}
	for _, want := range wantParts {
		if !strings.Contains(got, want) {
			t.Errorf("prompt misses %q", want)
		}
	}
	for _, unwanted := range []string{"SYSTEM-MARKER", "APPEND-MARKER", "running inside pig", "<docs>"} {
		if strings.Contains(got, unwanted) {
			t.Errorf("prompt contains %q", unwanted)
		}
	}
	if prompts[1] != got {
		t.Fatal("the system prompt changed between turns, which breaks the prompt cache")
	}
	assertTranscriptNamesYishan(t, session.Path())
}

// assertTranscriptNamesYishan checks the system prompt the session file
// records is the Yishan base prompt, not the SDK's default.
func assertTranscriptNamesYishan(t *testing.T, path string) {
	t.Helper()
	transcript, err := os.ReadFile(path)
	mustNoErr(t, err)
	if strings.Contains(string(transcript), "running inside pig") ||
		!strings.Contains(string(transcript), "Yishan's coding agent") {
		t.Fatal("the session file records the SDK's default prompt instead of the Yishan base prompt")
	}
}
