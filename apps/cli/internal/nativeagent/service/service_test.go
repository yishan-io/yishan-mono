package service

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/nativeagent/ui"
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
	agent, err := nativeagent.New(
		t.Context(),
		nativeagent.Options{
			AgentDir:     filepath.Join(root, "agent"),
			SessionsRoot: filepath.Join(root, "sessions"),
			UserHome:     filepath.Join(root, "home"),
		},
	)
	if err != nil {
		t.Fatal(err)
	}
	cwd := filepath.Join(root, "ws")
	if err := os.MkdirAll(cwd, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService(Deps{Agent: agent, Workspaces: fakeWorkspaces{"w1": {ID: "w1", Path: cwd}}})
	t.Cleanup(service.Shutdown)
	return &fixture{service: service, cwd: cwd}
}

func (f *fixture) start(t *testing.T, id string) SessionSnapshot {
	t.Helper()
	snapshot, err := f.service.Start(
		t.Context(),
		nil,
		AgentSessionStartParams{
			Protocol:    AgentSessionProtocol,
			SessionID:   id,
			TabID:       "tab-" + id,
			WorkspaceID: "w1",
			CWD:         f.cwd,
		},
	)
	if err != nil {
		t.Fatal(err)
	}
	return snapshot
}

// startWithSink starts a session whose events go to sink instead of a
// connection.
func (f *fixture) startWithSink(t *testing.T, id string, sink eventSink) {
	t.Helper()
	f.start(t, id)
	open, err := f.service.lookup(id)
	if err != nil {
		t.Fatal(err)
	}
	open.events.bind(sink, 0)
}

// reasonOf returns the agentSession reason an error carries.
func reasonOf(t *testing.T, err error) AgentSessionErrorReason {
	t.Helper()
	raw, marshalErr := json.Marshal(rpc.MapError(err).Data)
	if marshalErr != nil {
		t.Fatal(marshalErr)
	}
	var data AgentSessionErrorData
	if err := json.Unmarshal(raw, &data); err != nil {
		t.Fatalf("error %v has no reason data", err)
	}
	return data.Reason
}

func TestStartReturnsASnapshotAndTracksTheSession(t *testing.T) {
	f := newFixture(t)
	snapshot := f.start(t, "s1")
	if snapshot.Protocol != AgentSessionProtocol || snapshot.SessionID != "s1" || snapshot.CWD != f.cwd ||
		snapshot.Queue.Steering == nil {
		t.Fatalf("snapshot = %+v", snapshot)
	}
	active, err := f.service.ListActive(t.Context())
	if err != nil || len(active.Sessions) != 1 || active.Sessions[0].TabID != "tab-s1" ||
		active.Sessions[0].WorkspaceID != "w1" || active.Sessions[0].Status != ActiveSessionIdle {
		t.Fatalf("active = %+v, %v", active, err)
	}
	state, err := f.service.GetState(t.Context(), AgentSessionRef{SessionID: "s1"})
	if err != nil || state.SessionID != "s1" {
		t.Fatalf("state = %+v, %v", state, err)
	}
}

func TestStartReadOnlyGivesOnlyReadingToolsAndSaysSo(t *testing.T) {
	f := newFixture(t)
	snapshot, err := f.service.Start(t.Context(), nil, AgentSessionStartParams{
		Protocol: AgentSessionProtocol, SessionID: "s1", TabID: "tab-s1", WorkspaceID: "w1", CWD: f.cwd,
		ReadOnly: true,
	})
	if err != nil || !snapshot.ReadOnly {
		t.Fatalf("snapshot = %+v, %v", snapshot, err)
	}
	open, err := f.service.lookup("s1")
	if err != nil {
		t.Fatal(err)
	}
	tools := open.session.Scope().Tools
	if !slices.Equal(tools, session.ReadOnlyTools()) || slices.Contains(tools, "bash") {
		t.Fatalf("tools = %v", tools)
	}
	active, err := f.service.ListActive(t.Context())
	if err != nil || len(active.Sessions) != 1 || !active.Sessions[0].ReadOnly {
		t.Fatalf("active = %+v, %v", active, err)
	}
	if state, err := f.service.GetState(t.Context(), AgentSessionRef{SessionID: "s1"}); err != nil || !state.ReadOnly {
		t.Fatalf("state = %+v, %v", state, err)
	}
}

func TestStartValidatesItsInput(t *testing.T) {
	f := newFixture(t)
	valid := AgentSessionStartParams{
		Protocol:    AgentSessionProtocol,
		SessionID:   "s",
		TabID:       "t",
		WorkspaceID: "w1",
		CWD:         f.cwd,
	}
	cases := []struct {
		name   string
		mutate func(*AgentSessionStartParams)
		reason AgentSessionErrorReason
	}{
		{"old protocol", func(p *AgentSessionStartParams) { p.Protocol = 0 }, ReasonProtocolMismatch},
		{
			"newer protocol",
			func(p *AgentSessionStartParams) { p.Protocol = AgentSessionProtocol + 1 },
			ReasonProtocolMismatch,
		},
		{"missing tab", func(p *AgentSessionStartParams) { p.TabID = "" }, ReasonInvalidParams},
		{"unknown workspace", func(p *AgentSessionStartParams) { p.WorkspaceID = "nope" }, ReasonInvalidParams},
		{
			"unknown model",
			func(p *AgentSessionStartParams) { p.Model = &ModelRef{Provider: "nope", ID: "x"} },
			ReasonModelNotFound,
		},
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
	_, err := f.service.Start(
		t.Context(),
		nil,
		AgentSessionStartParams{
			Protocol:    AgentSessionProtocol,
			SessionID:   "dup",
			TabID:       "t2",
			WorkspaceID: "w1",
			CWD:         f.cwd,
		},
	)
	if reason := reasonOf(t, err); reason != ReasonSessionExists {
		t.Fatalf("reason = %s", reason)
	}
}

func TestStopUntracksTheSession(t *testing.T) {
	f := newFixture(t)
	f.start(t, "s")
	if result, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: "s"}); err != nil || result.Forced {
		t.Fatalf("stop = %+v, %v", result, err)
	}
	for name, call := range map[string]func() error{
		"getState": func() error {
			_, err := f.service.GetState(t.Context(), AgentSessionRef{SessionID: "s"})
			return err
		},
		"prompt": func() error {
			_, err := f.service.Prompt(t.Context(), AgentSessionPromptParams{SessionID: "s", Text: "x"})
			return err
		},
		"stop": func() error { _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: "s"}); return err },
	} {
		if reason := reasonOf(t, call()); reason != ReasonSessionNotFound {
			t.Errorf("%s after stop: reason %s", name, reason)
		}
	}
	f.start(t, "s") // the id is free again
}

func TestCommandsMapHostErrorsToReasons(t *testing.T) {
	f := newFixture(t)
	f.start(t, "s")
	_, err := f.service.Prompt(t.Context(), AgentSessionPromptParams{SessionID: "s", Text: "x", Delivery: "sideways"})
	if reason := reasonOf(t, err); reason != ReasonInvalidParams {
		t.Fatalf("bad delivery: %s", reason)
	}
	_, err = f.service.Rename(t.Context(), AgentSessionRenameParams{SessionID: "s", Title: " "})
	if reason := reasonOf(t, err); reason != ReasonInvalidParams {
		t.Fatalf("blank rename: %s", reason)
	}
	_, err = f.service.SetModel(
		t.Context(),
		AgentSessionSetModelParams{SessionID: "s", Model: ModelRef{Provider: "nope", ID: "x"}},
	)
	if reason := reasonOf(t, err); reason != ReasonModelNotFound {
		t.Fatalf("unknown model: %s", reason)
	}
	_, err = f.service.SaveAPIKey(t.Context(), AgentSessionSaveAPIKeyParams{Provider: "deepseek"})
	if reason := reasonOf(t, err); reason != ReasonInvalidParams {
		t.Fatalf("missing key: %s", reason)
	}
	_, err = f.service.Compact(t.Context(), AgentSessionCompactParams{SessionID: "s"})
	if reason := reasonOf(t, err); reason != ReasonNothingToCompact {
		t.Fatalf("compacting a new session: %s", reason)
	}
}

func TestProvidersAndSessionHistory(t *testing.T) {
	f := newFixture(t)
	if _, err := f.service.SaveAPIKey(
		t.Context(),
		AgentSessionSaveAPIKeyParams{Provider: "deepseek", Key: "sk-test"},
	); err != nil {
		t.Fatal(err)
	}
	providers, err := f.service.ListProviders(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	// Providers configured through the environment (an AWS profile, say) also
	// count as configured, so look deepseek up rather than assume its place.
	var deepseek *AgentProviderInfo
	for i := range providers.Providers {
		if providers.Providers[i].Provider == "deepseek" {
			deepseek = &providers.Providers[i]
		}
	}
	if deepseek == nil || !deepseek.Configured || deepseek.Type != "api_key" {
		t.Fatalf("deepseek = %+v", deepseek)
	}
	if _, err := f.service.Rename(
		t.Context(),
		AgentSessionRenameParams{SessionID: "missing", Title: "x"},
	); reasonOf(
		t,
		err,
	) != ReasonSessionNotFound {
		t.Fatalf("rename of a missing session: %v", err)
	}
	history, err := f.service.ListSessions(t.Context(), AgentSessionListSessionsParams{CWD: f.cwd})
	if err != nil || history.Sessions == nil {
		t.Fatalf("history = %+v, %v", history, err)
	}
	if _, err := f.service.ListSessions(
		t.Context(),
		AgentSessionListSessionsParams{},
	); reasonOf(
		t,
		err,
	) != ReasonInvalidParams {
		t.Fatalf("history without cwd: %v", err)
	}
	capabilities, _ := f.service.Capabilities(t.Context())
	if capabilities.Protocol != AgentSessionProtocol {
		t.Fatalf("capabilities = %+v", capabilities)
	}
}

// The whole pipeline over a real host: events reach the starting connection,
// a reattach replays what a dropped connection missed, and stop ends the
// stream with session_end.
func TestEventsFlowToTheConnectionAndReplayOnAttach(t *testing.T) {
	f := newFixture(t)
	first := &recordingSink{}
	f.startWithSink(t, "ev", first)
	if _, err := f.service.Rename(t.Context(), AgentSessionRenameParams{SessionID: "ev", Title: "one"}); err != nil {
		t.Fatal(err)
	}
	first.waitFor(t, 1)
	first.mu.Lock()
	first.failing = true // the desktop disconnects
	first.mu.Unlock()
	if _, err := f.service.Rename(t.Context(), AgentSessionRenameParams{SessionID: "ev", Title: "two"}); err != nil {
		t.Fatal(err)
	}
	seen := uint64(1)
	result, err := f.service.Attach(
		t.Context(),
		nil,
		AgentSessionAttachParams{Protocol: AgentSessionProtocol, SessionID: "ev", TabID: "tab-2", AfterSeq: &seen},
	)
	if err != nil {
		t.Fatal(err)
	}
	if !result.IsReplayComplete || len(result.Replay) != 1 || result.Replay[0].Seq != 2 || result.Snapshot.Seq != 2 ||
		result.Snapshot.Name != "two" {
		t.Fatalf("attach = %+v", result)
	}
	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: "ev"}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.service.Attach(
		t.Context(),
		nil,
		AgentSessionAttachParams{Protocol: AgentSessionProtocol, SessionID: "ev"},
	); reasonOf(
		t,
		err,
	) != ReasonSessionNotFound {
		t.Fatalf("attach after stop: %v", err)
	}
}

// An incomplete replay must be told apart from an empty one on the wire, where
// a nil list is [].
func TestAttachReportsAnIncompleteReplay(t *testing.T) {
	f := newFixture(t)
	f.start(t, "long")
	for i := range maxBufferedEvents + 10 {
		f.service.sessions["long"].events.append(TurnStartEvent{TurnIndex: i})
	}
	attach := func(afterSeq uint64) AgentSessionAttachResult {
		result, err := f.service.Attach(
			t.Context(),
			nil,
			AgentSessionAttachParams{Protocol: AgentSessionProtocol, SessionID: "long", AfterSeq: &afterSeq},
		)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	if dropped := attach(0); dropped.IsReplayComplete || len(dropped.Replay) != 0 {
		t.Fatalf("attach before the kept events: complete=%v len=%d", dropped.IsReplayComplete, len(dropped.Replay))
	}
	last := attach(0).Snapshot.Seq
	if current := attach(last); !current.IsReplayComplete || len(current.Replay) != 0 {
		t.Fatalf("attach at the last event: complete=%v len=%d", current.IsReplayComplete, len(current.Replay))
	}
}

func TestAttachChecksTheProtocol(t *testing.T) {
	f := newFixture(t)
	f.start(t, "p")
	if _, err := f.service.Attach(
		t.Context(),
		nil,
		AgentSessionAttachParams{Protocol: 0, SessionID: "p"},
	); reasonOf(
		t,
		err,
	) != ReasonProtocolMismatch {
		t.Fatalf("err = %v", err)
	}
}

func TestStopEndsTheStreamWithSessionEnd(t *testing.T) {
	f := newFixture(t)
	sink := &recordingSink{}
	f.startWithSink(t, "end", sink)
	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: "end"}); err != nil {
		t.Fatal(err)
	}
	_, types := sink.delivered()
	if len(types) == 0 || types[len(types)-1] != "session_end" {
		t.Fatalf("stream = %v, want it to end with session_end", types)
	}
}

func TestGetMessagesOfAFreshSession(t *testing.T) {
	f := newFixture(t)
	f.start(t, "gm")
	page, err := f.service.GetMessages(t.Context(), AgentSessionGetMessagesParams{SessionID: "gm"})
	if err != nil || page.Messages == nil || len(page.Messages) != 0 || page.HasMore {
		t.Fatalf("page = %+v, %v", page, err)
	}
	if _, err := f.service.GetMessages(
		t.Context(),
		AgentSessionGetMessagesParams{SessionID: "gm", BeforeEntryID: "nope"},
	); reasonOf(
		t,
		err,
	) != ReasonInvalidParams {
		t.Fatalf("unknown entry: %v", err)
	}
}

// A question asked through the session's UI port shows in the snapshot and is
// answered by respondUi.
func TestRespondUIAnswersAPendingQuestion(t *testing.T) {
	f := newFixture(t)
	f.start(t, "ask")
	open, err := f.service.lookup("ask")
	if err != nil {
		t.Fatal(err)
	}
	answers := make(chan ui.Answer, 1)
	go func() {
		answer, _ := ui.AskOne(t.Context(), open.ui, ui.Question{Kind: ui.KindText, Text: "Name?"})
		answers <- answer
	}()
	var state SessionSnapshot
	for range 200 {
		if state, _ = f.service.GetState(
			t.Context(),
			AgentSessionRef{SessionID: "ask"},
		); state.PendingUIRequest != nil {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	if state.PendingUIRequest == nil || state.PendingUIRequest.Question.Text != "Name?" {
		t.Fatalf("snapshot = %+v", state)
	}
	active, err := f.service.ListActive(t.Context())
	if err != nil || active.Sessions[0].Status != ActiveSessionWaiting {
		t.Fatalf("active while asking = %+v, %v", active, err)
	}
	if _, err := f.service.RespondUI(
		t.Context(),
		AgentSessionRespondUIParams{
			SessionID: "ask",
			RequestID: state.PendingUIRequest.RequestID,
			Answer:    UIAnswer{Text: "zhe"},
		},
	); err != nil {
		t.Fatal(err)
	}
	if answer := <-answers; answer.Text != "zhe" {
		t.Fatalf("answer = %+v", answer)
	}
	_, err = f.service.RespondUI(
		t.Context(),
		AgentSessionRespondUIParams{SessionID: "ask", RequestID: state.PendingUIRequest.RequestID},
	)
	if reasonOf(t, err) != ReasonUIRequestExpired {
		t.Fatalf("second answer: %v", err)
	}
}

func TestWorkspaceCleanupStopsItsSessionsAndRefusesNewOnes(t *testing.T) {
	f := newFixture(t)
	f.service.deps.Workspaces.(fakeWorkspaces)["w2"] = workspace.Workspace{ID: "w2", Path: f.cwd}
	sink := &recordingSink{}
	f.startWithSink(t, "in-w1", sink)
	other, err := f.service.Start(
		t.Context(),
		nil,
		AgentSessionStartParams{
			Protocol:    AgentSessionProtocol,
			SessionID:   "in-w2",
			TabID:       "t",
			WorkspaceID: "w2",
			CWD:         f.cwd,
		},
	)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.service.BeginWorkspaceCleanup(t.Context(), "w1"); err != nil {
		t.Fatal(err)
	}
	if _, err := f.service.GetState(
		t.Context(),
		AgentSessionRef{SessionID: "in-w1"},
	); reasonOf(
		t,
		err,
	) != ReasonSessionNotFound {
		t.Fatalf("w1 session after cleanup: %v", err)
	}
	if _, types := sink.delivered(); len(types) == 0 || types[len(types)-1] != "session_end" {
		t.Fatalf("w1 stream = %v", types)
	}
	if _, err := f.service.GetState(t.Context(), AgentSessionRef{SessionID: other.SessionID}); err != nil {
		t.Fatalf("the w2 session was stopped: %v", err)
	}
	_, err = f.service.Start(
		t.Context(),
		nil,
		AgentSessionStartParams{
			Protocol:    AgentSessionProtocol,
			SessionID:   "late",
			TabID:       "t",
			WorkspaceID: "w1",
			CWD:         f.cwd,
		},
	)
	if reasonOf(t, err) != ReasonWorkspaceClosing {
		t.Fatalf("start in a closing workspace: %v", err)
	}
	f.service.FinishWorkspaceCleanup("w1")
	f.start(t, "after")
}

func TestListSkillsListsTheSkillsOfACwd(t *testing.T) {
	f := newFixture(t)
	dir := filepath.Join(f.cwd, ".agents", "skills", "review")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(
		filepath.Join(dir, "SKILL.md"),
		[]byte("---\nname: review\ndescription: Review a change\n---\n\nReview it.\n"),
		0o644,
	); err != nil {
		t.Fatal(err)
	}
	result, err := f.service.ListSkills(t.Context(), AgentSessionListSkillsParams{CWD: f.cwd})
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, skill := range result.Skills {
		if skill.Name == "review" {
			found = skill.Scope == "project" && skill.Description == "Review a change" && skill.ModelInvocable
		}
	}
	if !found {
		t.Fatalf("skills = %+v", result.Skills)
	}
	if _, err := f.service.ListSkills(
		t.Context(),
		AgentSessionListSkillsParams{},
	); reasonOf(
		t,
		err,
	) != ReasonInvalidParams {
		t.Fatalf("no cwd: %v", err)
	}
}
