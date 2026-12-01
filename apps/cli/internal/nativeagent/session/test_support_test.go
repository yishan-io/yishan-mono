package session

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

	"yishan/apps/cli/internal/nativeagent/history"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/nativeagent/resource"
)

type fixture struct {
	providers *provider.Service
	deps      Deps
	root      string
	pigHome   string

	mu       sync.Mutex
	fauxes   int
	sessions []*Session
}

type fixtureOptions struct {
	settings   string
	extensions []extension.InlineExtension
	stopGrace  time.Duration
}

// newFixture builds a model runtime and session deps over temp dirs. PIG_HOME
// points at an empty dir so a test can assert nothing wrote to PiG's own
// config root. Sessions it opens stop when the test ends.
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
	providers, err := provider.New(t.Context(), provider.Options{AgentDir: agentDir})
	mustNoErr(t, err)
	f := &fixture{providers: providers, root: root, pigHome: pigHome, deps: Deps{
		Models: providers.Runtime(), AgentDir: agentDir, History: history.Store{Root: filepath.Join(root, "sessions")},
		Resources:  resource.Finder{AgentDir: agentDir, UserHome: filepath.Join(root, "home")},
		Extensions: opts.extensions, StopGrace: opts.stopGrace,
	}}
	t.Cleanup(func() {
		f.mu.Lock()
		sessions := f.sessions
		f.mu.Unlock()
		for _, session := range sessions {
			session.Stop()
		}
		providers.Close()
	})
	return f
}

// Open opens a session with the fixture's deps; it stops with the test.
func (f *fixture) Open(ctx context.Context, opts OpenOptions) (*Session, error) {
	session, err := Open(ctx, f.deps, opts)
	if err == nil {
		f.mu.Lock()
		f.sessions = append(f.sessions, session)
		f.mu.Unlock()
	}
	return session, err
}

// fauxModel registers a scripted provider of its own with the shared model
// runtime, so the model resolves through the same path a real one does.
func (f *fixture) fauxModel(t *testing.T, tokensPerSecond int, steps ...ai.FauxResponseStep) ModelRef {
	t.Helper()
	f.mu.Lock()
	providerID := fmt.Sprintf("faux%d", f.fauxes)
	f.fauxes++
	f.mu.Unlock()
	faux := ai.NewFauxProvider(ai.FauxConfig{ProviderID: providerID, Model: "m", TokensPerSecond: tokensPerSecond})
	faux.SetResponses(steps)
	mustNoErr(t, f.providers.Runtime().RegisterNativeProvider(faux.Provider()))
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
	session, err := f.Open(t.Context(), OpenOptions{SessionID: id, CWD: cwd, Model: model})
	mustNoErr(t, err)
	return session
}

func reply(text string) ai.FauxResponseStep {
	return ai.FauxStaticStep(ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxText(text)}, StopReason: "stop"})
}

func callTool(name string, args map[string]any) ai.FauxResponseStep {
	return ai.FauxStaticStep(
		ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxToolCall(name, args, nil)}, StopReason: "toolUse"},
	)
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
