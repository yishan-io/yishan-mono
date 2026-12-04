package nativeagent

import (
	"context"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/memory"
	memorytool "yishan/apps/cli/internal/nativeagent/ext/memory"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
)

// renderedMemory renders a different memory on every call.
type renderedMemory struct {
	memorytool.Backend
	mu    sync.Mutex
	calls int
}

func (r *renderedMemory) RenderContent(context.Context, memory.RenderRequest) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.calls++
	return strings.Repeat("- Use bun (project: use-bun)\n", r.calls), nil
}

// systemPrompts records the system prompt of every request and replies "ok".
type systemPrompts struct {
	mu      sync.Mutex
	prompts []string
}

func (s *systemPrompts) step() ai.FauxResponseStep {
	return ai.FauxFactoryStep(func(
		request ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model,
	) (ai.AssistantMessage, error) {
		for _, message := range request.Messages() {
			if system, ok := message.(ai.SystemMessage); ok {
				s.mu.Lock()
				s.prompts = append(s.prompts, ai.GetCurrentSystemPrompt([]ai.Message{system}))
				s.mu.Unlock()
			}
		}
		return ai.AssistantMessage{
			Content: []ai.AssistantContentBlock{ai.TextContent{Text: "ok"}}, StopReason: ai.StopReasonStop,
		}, nil
	})
}

// The session's memory is a section of its prompt, before the cwd, and it
// stays as it was at the first run.
func TestSessionPromptCarriesItsMemory(t *testing.T) {
	root := t.TempDir()
	t.Setenv("PIG_HOME", filepath.Join(root, "pighome"))
	backend := &renderedMemory{}
	agent, err := New(t.Context(), Options{
		AgentDir: filepath.Join(root, "agent"), SessionsRoot: filepath.Join(root, "sessions"),
		UserHome: filepath.Join(root, "home"), Credentials: ai.NewInMemoryCredentialStore(),
		Tools: Tools{Memory: backend},
	})
	mustNoErr(t, err)
	t.Cleanup(agent.Close)
	f := &fixture{agent: agent, root: root}
	recorder := &systemPrompts{}
	model := f.fauxModel(t, recorder.step(), recorder.step())
	opened, err := agent.Open(t.Context(), session.OpenOptions{
		SessionID: "s1", CWD: f.workspace(t, "w"), Model: model, Scope: scope.Scope{ProjectID: "p1"},
	})
	mustNoErr(t, err)
	t.Cleanup(func() { opened.Stop() })
	promptAndWait(t, opened, "first")
	promptAndWait(t, opened, "second")

	prompts := recorder.prompts
	want := "<memory>\n- Use bun (project: use-bun)\n</memory>\n\n<cwd>"
	if len(prompts) != 2 || !strings.Contains(prompts[0], want) || prompts[1] != prompts[0] {
		t.Fatalf("prompts = %q", prompts)
	}
	for _, tool := range []string{"memory_search", "memory_read", "memory_save"} {
		if !strings.Contains(prompts[0], tool) {
			t.Errorf("the prompt does not list %s", tool)
		}
	}
}
