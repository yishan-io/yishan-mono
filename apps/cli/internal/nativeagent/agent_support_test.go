package nativeagent

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/session"
)

type fixture struct {
	agent       *Agent
	credentials ai.CredentialStore
	root        string
	pigHome     string

	mu     sync.Mutex
	fauxes int
}

// newFixture builds an agent over temp dirs. PIG_HOME points at an empty dir
// so a test can assert the agent never wrote to PiG's own config root.
func newFixture(t *testing.T) *fixture {
	t.Helper()
	root := t.TempDir()
	pigHome := filepath.Join(root, "pighome")
	t.Setenv("PIG_HOME", pigHome)
	agentDir := filepath.Join(root, "agent")
	mustNoErr(t, os.MkdirAll(agentDir, 0o755))
	credentials := ai.NewInMemoryCredentialStore()
	agent, err := New(t.Context(), Options{AgentDir: agentDir, SessionsRoot: filepath.Join(root, "sessions"),
		Credentials: credentials, UserHome: filepath.Join(root, "home")})
	mustNoErr(t, err)
	t.Cleanup(agent.Close)
	return &fixture{agent: agent, credentials: credentials, root: root, pigHome: pigHome}
}

// fauxModel registers a scripted provider of its own with the agent's model runtime.
func (f *fixture) fauxModel(t *testing.T, steps ...ai.FauxResponseStep) session.ModelRef {
	t.Helper()
	f.mu.Lock()
	providerID := fmt.Sprintf("faux%d", f.fauxes)
	f.fauxes++
	f.mu.Unlock()
	faux := ai.NewFauxProvider(ai.FauxConfig{ProviderID: providerID, Model: "m"})
	faux.SetResponses(steps)
	mustNoErr(t, f.agent.providers.Runtime().RegisterNativeProvider(faux.Provider()))
	return session.ModelRef{Provider: providerID, ID: "m"}
}

func (f *fixture) workspace(t *testing.T, name string) string {
	t.Helper()
	dir := filepath.Join(f.root, "ws", name)
	mustNoErr(t, os.MkdirAll(dir, 0o755))
	return dir
}

func (f *fixture) open(t *testing.T, id, cwd string, model session.ModelRef) *session.Session {
	t.Helper()
	opened, err := f.agent.Open(t.Context(), session.OpenOptions{SessionID: id, CWD: cwd, Model: model})
	mustNoErr(t, err)
	return opened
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
func promptAndWait(t *testing.T, s *session.Session, text string) {
	t.Helper()
	if _, err := s.Prompt(t.Context(), text, session.PromptOptions{}); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	mustNoErr(t, s.WaitForIdle(ctx))
}

// lastReply is the text of the session's last assistant message.
func lastReply(s *session.Session) string {
	page, err := s.Messages(context.Background(), "", 0)
	if err != nil {
		return ""
	}
	for i := len(page.Messages) - 1; i >= 0; i-- {
		if message := page.Messages[i]; message.Role == conversation.RoleAssistant {
			var text string
			for _, block := range message.Content {
				text += block.Text
			}
			return text
		}
	}
	return ""
}

func mustNoErr(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
