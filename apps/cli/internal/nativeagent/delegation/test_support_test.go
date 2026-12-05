package delegation

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
)

// memoryLog keeps custom entries the way a session does: marshalled as JSON,
// in append order, filtered by type when read.
type memoryLog struct {
	types   []string
	entries []session.Entry
	failing error
}

func (m *memoryLog) AppendEntry(customType string, data any) error {
	if m.failing != nil {
		return m.failing
	}
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	at := time.Date(2026, 12, 5, 10, 0, len(m.entries), 0, time.UTC)
	m.types = append(m.types, customType)
	m.entries = append(m.entries, session.Entry{ID: fmt.Sprint("e", len(m.entries)), Timestamp: at, Data: raw})
	return nil
}

func (m *memoryLog) Entries(_ context.Context, customType string) ([]session.Entry, error) {
	var out []session.Entry
	for i, entry := range m.entries {
		if m.types[i] == customType {
			out = append(out, entry)
		}
	}
	return out, nil
}

func mustRecord(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func start(runID string) Start {
	return Start{
		RunID: runID, ChildSessionID: "child-" + runID, Role: "explore", Prompt: "look at " + runID,
		Background: true, ToolCallID: "call-" + runID, CWD: "/work", WorkspaceID: "ws",
		Placement: PlacementInline, Relation: RelationOwned,
	}
}

// agentFixture is a real agent over temp dirs, with scripted models.
type agentFixture struct {
	agent  *nativeagent.Agent
	root   string
	fauxes int
	// tools gives parents opened after it is set the Agent tool.
	tools *Runner
}

func newAgentFixture(t *testing.T) *agentFixture {
	t.Helper()
	root := t.TempDir()
	t.Setenv("PIG_HOME", filepath.Join(root, "pighome"))
	agentDir := filepath.Join(root, "agent")
	mustNoErr(t, os.MkdirAll(agentDir, 0o755))
	agent, err := nativeagent.New(t.Context(), nativeagent.Options{
		AgentDir: agentDir, SessionsRoot: filepath.Join(root, "sessions"),
		UserHome: filepath.Join(root, "home"), StopGrace: 300 * time.Millisecond,
	})
	mustNoErr(t, err)
	t.Cleanup(agent.Close)
	return &agentFixture{agent: agent, root: root}
}

// fauxModel registers a scripted provider of its own; the parent never
// prompts in these tests, so its steps all answer the child.
func (f *agentFixture) fauxModel(t *testing.T, steps ...ai.FauxResponseStep) session.ModelRef {
	t.Helper()
	providerID := fmt.Sprintf("faux%d", f.fauxes)
	f.fauxes++
	faux := ai.NewFauxProvider(ai.FauxConfig{ProviderID: providerID, Model: "m"})
	faux.SetResponses(steps)
	mustNoErr(t, f.agent.Providers().Runtime().RegisterNativeProvider(faux.Provider()))
	return session.ModelRef{Provider: providerID, ID: "m"}
}

// parent opens a parent session in a workspace of its own.
func (f *agentFixture) parent(t *testing.T, model session.ModelRef) *session.Session {
	t.Helper()
	cwd := filepath.Join(f.root, "ws")
	mustNoErr(t, os.MkdirAll(cwd, 0o755))
	opts := session.OpenOptions{SessionID: "parent", CWD: cwd, Model: model}
	if f.tools != nil {
		opts.SelfExtensions = f.tools.Extensions
	}
	opened, err := f.agent.Open(t.Context(), opts)
	mustNoErr(t, err)
	return opened
}

// runner makes a Runner over the fixture's agent, shut down at cleanup.
func (f *agentFixture) runner(t *testing.T, roles roleSet, scheduler *Scheduler) (*Runner, *changeLog) {
	t.Helper()
	changes := &changeLog{}
	runner := NewRunner(Deps{Sessions: AgentOpener{f.agent}, Roles: roles, Scheduler: scheduler, OnChange: changes.add})
	t.Cleanup(runner.Shutdown)
	f.tools = runner
	return runner, changes
}

func request(parent *session.Session, roleName string) Request {
	cwd := parent.State().CWD
	return Request{Parent: parent, CWD: cwd, Role: roleName, Prompt: "do the task"}
}

// roleSet is a Roles of fixed roles.
type roleSet map[string]role.Role

func (s roleSet) Get(name string) (role.Role, error) {
	found, ok := s[name]
	if !ok {
		return role.Role{}, role.ErrNotFound
	}
	return found, nil
}

func (s roleSet) List() (role.Listing, error) {
	var listing role.Listing
	for _, found := range s {
		listing.Roles = append(listing.Roles, found)
	}
	slices.SortFunc(listing.Roles, func(a, b role.Role) int { return strings.Compare(a.Name, b.Name) })
	return listing, nil
}

func testRole(name string, access role.Access) role.Role {
	return role.Role{Name: name, Prompt: "You are " + name + ".", Tools: []string{"read", "ls"}, Access: access}
}

// changeLog keeps a Runner's run changes.
type changeLog struct {
	mu   sync.Mutex
	list []RunChange
}

func (c *changeLog) add(change RunChange) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.list = append(c.list, change)
}

func (c *changeLog) statuses() []Status {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := make([]Status, 0, len(c.list))
	for _, change := range c.list {
		out = append(out, change.Status)
	}
	return out
}

func reply(text string) ai.FauxResponseStep {
	return ai.FauxStaticStep(ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxText(text)}, StopReason: "stop"})
}

func callTool(name string, args map[string]any) ai.FauxResponseStep {
	return ai.FauxStaticStep(
		ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxToolCall(name, args, nil)}, StopReason: "toolUse"},
	)
}

// slowModel registers a model whose one reply streams for minutes, until a
// stop aborts it; started is closed when the reply is asked for. (A faux
// model's factory gets no cancellation signal, so it cannot wait for one.)
func (f *agentFixture) slowModel(t *testing.T, started chan<- struct{}) session.ModelRef {
	t.Helper()
	providerID := fmt.Sprintf("faux%d", f.fauxes)
	f.fauxes++
	faux := ai.NewFauxProvider(ai.FauxConfig{ProviderID: providerID, Model: "m", TokensPerSecond: 5})
	faux.SetResponses([]ai.FauxResponseStep{ai.FauxFactoryStep(func(
		ai.TranscriptContext, ai.StreamOptions, *ai.FauxProviderState, *ai.Model,
	) (ai.AssistantMessage, error) {
		close(started)
		return ai.AssistantMessage{
			Content:    []ai.AssistantContentBlock{ai.TextContent{Text: strings.Repeat("word ", 2000)}},
			StopReason: ai.StopReasonStop,
		}, nil
	})})
	mustNoErr(t, f.agent.Providers().Runtime().RegisterNativeProvider(faux.Provider()))
	return session.ModelRef{Provider: providerID, ID: "m"}
}

func waitDone(t *testing.T, done <-chan struct{}) {
	t.Helper()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("timed out")
	}
}

func mustNoErr(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
