package host

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
)

type fixture struct {
	host    *Host
	root    string
	pigHome string

	mu        sync.Mutex
	providers int
}

type fixtureOptions struct {
	settings   string
	extensions []extension.InlineExtension
	stopGrace  time.Duration
}

// newFixture builds a host over temp dirs. PIG_HOME points at an empty dir
// so a test can assert the host never wrote to PiG's own config root.
func newFixture(t *testing.T, opts fixtureOptions) *fixture {
	t.Helper()
	root := t.TempDir()
	pigHome := filepath.Join(root, "pighome")
	t.Setenv("PIG_HOME", pigHome)
	agentDir := filepath.Join(root, "agent")
	mustNoErr(t, os.MkdirAll(agentDir, 0o755))
	if opts.settings != "" {
		mustNoErr(t, os.WriteFile(filepath.Join(agentDir, "settings.json"), []byte(opts.settings), 0o644))
	}
	host, err := New(t.Context(), Options{AgentDir: agentDir, SessionsRoot: filepath.Join(root, "sessions"), Extensions: opts.extensions,
		StopGrace: opts.stopGrace, UserHome: filepath.Join(root, "home")})
	mustNoErr(t, err)
	t.Cleanup(host.Close)
	return &fixture{host: host, root: root, pigHome: pigHome}
}

// fauxModel registers a scripted provider of its own with the host's model
// runtime, so the model resolves through the same path a real one does.
func (f *fixture) fauxModel(t *testing.T, tokensPerSecond int, steps ...ai.FauxResponseStep) ModelRef {
	t.Helper()
	f.mu.Lock()
	providerID := fmt.Sprintf("faux%d", f.providers)
	f.providers++
	f.mu.Unlock()
	provider := ai.NewFauxProvider(ai.FauxConfig{ProviderID: providerID, Model: "m", TokensPerSecond: tokensPerSecond})
	provider.SetResponses(steps)
	mustNoErr(t, f.host.models.RegisterNativeProvider(provider.Provider()))
	return ModelRef{Provider: providerID, ID: "m"}
}

func (f *fixture) workspace(t *testing.T, name string) string {
	t.Helper()
	dir := filepath.Join(f.root, "ws", name)
	mustNoErr(t, os.MkdirAll(dir, 0o755))
	return dir
}

func (f *fixture) open(t *testing.T, id string, cwd string, model ModelRef) *Session {
	t.Helper()
	session, err := f.host.Open(t.Context(), OpenOptions{SessionID: id, CWD: cwd, Model: model})
	mustNoErr(t, err)
	return session
}

func reply(text string) ai.FauxResponseStep {
	return ai.FauxStaticStep(ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxText(text)}, StopReason: "stop"})
}

func callTool(name string, args map[string]any) ai.FauxResponseStep {
	return ai.FauxStaticStep(ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxToolCall(name, args, nil)}, StopReason: "toolUse"})
}

// promptAndWait submits text and blocks until the turn settles.
func promptAndWait(t *testing.T, s *Session, text string) {
	t.Helper()
	disposition, err := s.Prompt(t.Context(), text, PromptOptions{})
	mustNoErr(t, err)
	if disposition != DispositionStarted {
		t.Fatalf("disposition = %q, want started", disposition)
	}
	waitIdle(t, s)
}

func waitIdle(t *testing.T, s *Session) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	mustNoErr(t, s.inner.WaitForIdle(ctx))
}

// waitStreaming blocks until the session streams its first update.
func waitStreaming(t *testing.T, s *Session) {
	t.Helper()
	got := make(chan struct{}, 1)
	unsubscribe := s.inner.SubscribeFunc(func(event agent.AgentEvent) {
		if _, ok := event.(agent.MessageUpdateEvent); ok {
			select {
			case got <- struct{}{}:
			default:
			}
		}
	})
	defer unsubscribe()
	select {
	case <-got:
	case <-time.After(10 * time.Second):
		t.Fatal("no streaming update")
	}
}

func lastReply(s *Session) string {
	if text := s.inner.LastAssistantText(); text != nil {
		return *text
	}
	return ""
}

func userTexts(s *Session) []string {
	var texts []string
	for _, message := range s.inner.Messages() {
		if message.User != nil {
			texts = append(texts, fmt.Sprint(message.User.Content))
		}
	}
	return texts
}

func mustNoErr(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
