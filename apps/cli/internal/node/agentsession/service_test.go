package agentsession

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/agent/ys/host"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

type fakeWorkspaces map[string]workspace.Workspace

func (w fakeWorkspaces) GetWorkspace(id string) (workspace.Workspace, error) {
	if ws, ok := w[id]; ok {
		return ws, nil
	}
	return workspace.Workspace{}, errors.New("no such workspace")
}

type fixture struct {
	service *Service
	cwd     string
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	root := t.TempDir()
	t.Setenv("PIG_HOME", filepath.Join(root, "pighome"))
	agentHost, err := host.New(t.Context(), host.Options{AgentDir: filepath.Join(root, "agent"), SessionsRoot: filepath.Join(root, "sessions")})
	if err != nil {
		t.Fatal(err)
	}
	cwd := filepath.Join(root, "ws")
	if err := os.MkdirAll(cwd, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService(Deps{Host: agentHost, Workspaces: fakeWorkspaces{"w1": {ID: "w1", Path: cwd}}})
	t.Cleanup(service.Shutdown)
	return &fixture{service: service, cwd: cwd}
}

func (f *fixture) start(t *testing.T, id string) rpc.SessionSnapshot {
	t.Helper()
	snapshot, err := f.service.Start(t.Context(), nil, rpc.AgentSessionStartParams{Protocol: rpc.AgentSessionProtocol, SessionID: id, TabID: "tab-" + id, WorkspaceID: "w1", CWD: f.cwd})
	if err != nil {
		t.Fatal(err)
	}
	return snapshot
}

// reasonOf returns the agentSession reason an error carries.
func reasonOf(t *testing.T, err error) rpc.AgentSessionErrorReason {
	t.Helper()
	raw, marshalErr := json.Marshal(rpc.MapRPCError(err).Data)
	if marshalErr != nil {
		t.Fatal(marshalErr)
	}
	var data rpc.AgentSessionErrorData
	if err := json.Unmarshal(raw, &data); err != nil {
		t.Fatalf("error %v has no reason data", err)
	}
	return data.Reason
}

func TestStartReturnsASnapshotAndTracksTheSession(t *testing.T) {
	f := newFixture(t)
	snapshot := f.start(t, "s1")
	if snapshot.Protocol != rpc.AgentSessionProtocol || snapshot.SessionID != "s1" || snapshot.CWD != f.cwd || snapshot.Queue.Steering == nil {
		t.Fatalf("snapshot = %+v", snapshot)
	}
	active, err := f.service.ListActive(t.Context())
	if err != nil || len(active.Sessions) != 1 || active.Sessions[0].TabID != "tab-s1" || active.Sessions[0].WorkspaceID != "w1" {
		t.Fatalf("active = %+v, %v", active, err)
	}
	state, err := f.service.GetState(t.Context(), rpc.AgentSessionRef{SessionID: "s1"})
	if err != nil || state.SessionID != "s1" {
		t.Fatalf("state = %+v, %v", state, err)
	}
}

func TestStartValidatesItsInput(t *testing.T) {
	f := newFixture(t)
	valid := rpc.AgentSessionStartParams{Protocol: rpc.AgentSessionProtocol, SessionID: "s", TabID: "t", WorkspaceID: "w1", CWD: f.cwd}
	cases := []struct {
		name   string
		mutate func(*rpc.AgentSessionStartParams)
		reason rpc.AgentSessionErrorReason
	}{
		{"old protocol", func(p *rpc.AgentSessionStartParams) { p.Protocol = 0 }, rpc.ReasonProtocolMismatch},
		{"newer protocol", func(p *rpc.AgentSessionStartParams) { p.Protocol = rpc.AgentSessionProtocol + 1 }, rpc.ReasonProtocolMismatch},
		{"missing tab", func(p *rpc.AgentSessionStartParams) { p.TabID = "" }, rpc.ReasonInvalidParams},
		{"unknown workspace", func(p *rpc.AgentSessionStartParams) { p.WorkspaceID = "nope" }, rpc.ReasonInvalidParams},
		{"unknown model", func(p *rpc.AgentSessionStartParams) { p.Model = &rpc.ModelRef{Provider: "nope", ID: "x"} }, rpc.ReasonModelNotFound},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			params := valid
			tc.mutate(&params)
			_, err := f.service.Start(t.Context(), nil, params)
			if got := reasonOf(t, err); got != tc.reason {
				t.Fatalf("reason = %s, want %s (err %v)", got, tc.reason, err)
			}
		})
	}
}

func TestStartRejectsAnOpenSessionID(t *testing.T) {
	f := newFixture(t)
	f.start(t, "dup")
	_, err := f.service.Start(t.Context(), nil, rpc.AgentSessionStartParams{Protocol: rpc.AgentSessionProtocol, SessionID: "dup", TabID: "t2", WorkspaceID: "w1", CWD: f.cwd})
	if reason := reasonOf(t, err); reason != rpc.ReasonSessionExists {
		t.Fatalf("reason = %s", reason)
	}
}

func TestStopUntracksTheSession(t *testing.T) {
	f := newFixture(t)
	f.start(t, "s")
	if result, err := f.service.Stop(t.Context(), rpc.AgentSessionRef{SessionID: "s"}); err != nil || result.Forced {
		t.Fatalf("stop = %+v, %v", result, err)
	}
	for name, call := range map[string]func() error{
		"getState": func() error {
			_, err := f.service.GetState(t.Context(), rpc.AgentSessionRef{SessionID: "s"})
			return err
		},
		"prompt": func() error {
			_, err := f.service.Prompt(t.Context(), rpc.AgentSessionPromptParams{SessionID: "s", Text: "x"})
			return err
		},
		"stop": func() error { _, err := f.service.Stop(t.Context(), rpc.AgentSessionRef{SessionID: "s"}); return err },
	} {
		if reason := reasonOf(t, call()); reason != rpc.ReasonSessionNotFound {
			t.Errorf("%s after stop: reason %s", name, reason)
		}
	}
	f.start(t, "s") // the id is free again
}

func TestCommandsMapHostErrorsToReasons(t *testing.T) {
	f := newFixture(t)
	f.start(t, "s")
	_, err := f.service.Prompt(t.Context(), rpc.AgentSessionPromptParams{SessionID: "s", Text: "x", Delivery: "sideways"})
	if reason := reasonOf(t, err); reason != rpc.ReasonInvalidParams {
		t.Fatalf("bad delivery: %s", reason)
	}
	_, err = f.service.Rename(t.Context(), rpc.AgentSessionRenameParams{SessionID: "s", Title: " "})
	if reason := reasonOf(t, err); reason != rpc.ReasonInvalidParams {
		t.Fatalf("blank rename: %s", reason)
	}
	_, err = f.service.SetModel(t.Context(), rpc.AgentSessionSetModelParams{SessionID: "s", Model: rpc.ModelRef{Provider: "nope", ID: "x"}})
	if reason := reasonOf(t, err); reason != rpc.ReasonModelNotFound {
		t.Fatalf("unknown model: %s", reason)
	}
	_, err = f.service.SaveAPIKey(t.Context(), rpc.AgentSessionSaveAPIKeyParams{Provider: "deepseek"})
	if reason := reasonOf(t, err); reason != rpc.ReasonInvalidParams {
		t.Fatalf("missing key: %s", reason)
	}
}

func TestProvidersAndSessionHistory(t *testing.T) {
	f := newFixture(t)
	if _, err := f.service.SaveAPIKey(t.Context(), rpc.AgentSessionSaveAPIKeyParams{Provider: "deepseek", Key: "sk-test"}); err != nil {
		t.Fatal(err)
	}
	providers, err := f.service.ListProviders(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	// Providers configured through the environment (an AWS profile, say) also
	// count as configured, so look deepseek up rather than assume its place.
	var deepseek *rpc.AgentProviderInfo
	for i := range providers.Providers {
		if providers.Providers[i].Provider == "deepseek" {
			deepseek = &providers.Providers[i]
		}
	}
	if deepseek == nil || !deepseek.Configured || deepseek.Type != "api_key" {
		t.Fatalf("deepseek = %+v", deepseek)
	}
	if _, err := f.service.Rename(t.Context(), rpc.AgentSessionRenameParams{SessionID: "missing", Title: "x"}); reasonOf(t, err) != rpc.ReasonSessionNotFound {
		t.Fatalf("rename of a missing session: %v", err)
	}
	history, err := f.service.ListSessions(t.Context(), rpc.AgentSessionListSessionsParams{CWD: f.cwd})
	if err != nil || history.Sessions == nil {
		t.Fatalf("history = %+v, %v", history, err)
	}
	if _, err := f.service.ListSessions(t.Context(), rpc.AgentSessionListSessionsParams{}); reasonOf(t, err) != rpc.ReasonInvalidParams {
		t.Fatalf("history without cwd: %v", err)
	}
	capabilities, _ := f.service.Capabilities(t.Context())
	if capabilities.Protocol != rpc.AgentSessionProtocol {
		t.Fatalf("capabilities = %+v", capabilities)
	}
}
