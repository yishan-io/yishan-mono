package service

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"yishan/apps/cli/internal/agent/claudestream"
)

// fakeClaudeScript answers initialize and runs every prompt as one text turn.
const fakeClaudeScript = `#!/bin/sh
while IFS= read -r line; do
  case "$line" in
    *'"subtype":"initialize"'*)
      id=$(printf '%s' "$line" | sed 's/.*"request_id":"\([^"]*\)".*/\1/')
      printf '{"type":"control_response","response":{"subtype":"success","request_id":"%s",` +
	`"response":{"current_permission_mode":"default","models":[{"value":"default","resolvedModel":` +
	`"claude-haiku-5-5","displayName":"Default","supportsEffort":true,"supportedEffortLevels":["low","high"]},` +
	`{"value":"opus","resolvedModel":"claude-opus-5-5","displayName":"Opus","supportsEffort":true,` +
	`"supportedEffortLevels":["low","high","max"]}],"commands":[{"name":"clear","builtin":true},` +
	`{"name":"shout","description":"Shout (project)","argumentHint":"<text>"}],` +
	`"agents":[{"name":"pirate","description":"Talks like a pirate"}]}}}\n' "$id";;
    *'"subtype":"set_permission_mode"'*)
      id=$(printf '%s' "$line" | sed 's/.*"request_id":"\([^"]*\)".*/\1/')
      mode=$(printf '%s' "$line" | sed 's/.*"mode":"\([^"]*\)".*/\1/')
      printf '{"type":"control_response","response":{"subtype":"success","request_id":"%s",` +
	`"response":{"mode":"%s"}}}\n' "$id" "$mode";;
    *'needs approval'*'"type":"user"'*)
      printf '%s\n' '{"type":"system","subtype":"init","model":"claude-haiku-5-5"}' \
        '{"type":"control_request","request_id":"ask-1","request":{"subtype":"can_use_tool",` +
	`"tool_name":"Bash","input":{"command":"ls"},"tool_use_id":"t1"}}';;
    *'"behavior":"allow"'*'"type":"control_response"'*)
      printf '%s\n' '{"type":"result","subtype":"success","usage":{"input_tokens":1,"output_tokens":2}}';;
    *'"subtype":"set_model"'*)
      id=$(printf '%s' "$line" | sed 's/.*"request_id":"\([^"]*\)".*/\1/')
      printf '{"type":"control_response","response":{"subtype":"success","request_id":"%s",` +
	`"response":{"model":"claude-opus-5-5"}}}\n' "$id";;
    *'"subtype":"get_context_usage"'*)
      id=$(printf '%s' "$line" | sed 's/.*"request_id":"\([^"]*\)".*/\1/')
      printf '{"type":"control_response","response":{"subtype":"success","request_id":"%s",` +
	`"response":{"totalTokens":1200,"maxTokens":200000}}}\n' "$id";;
    *'"type":"control_request"'*)
      id=$(printf '%s' "$line" | sed 's/.*"request_id":"\([^"]*\)".*/\1/')
      printf '{"type":"control_response","response":{"subtype":"success","request_id":"%s"}}\n' "$id";;
    *'"content":"/compact'*)
      printf '%s\n' '{"type":"system","subtype":"status","status":"compacting"}' \
        '{"type":"system","subtype":"init","model":"claude-haiku-5-5"}' \
        '{"type":"system","subtype":"compact_boundary","compact_metadata":{"trigger":"manual","pre_tokens":900}}' \
        '{"type":"user","isSynthetic":true,"message":{"role":"user","content":"Summary: hi"}}' \
        '{"type":"result","subtype":"success","num_turns":0,"total_cost_usd":0.002}';;
    *'"type":"user"'*)
      printf '%s\n' '{"type":"system","subtype":"init","model":"claude-haiku-5-5"}' \
        '{"type":"assistant","message":{"id":"m1","role":"assistant","model":"claude-haiku-5-5",` +
	`"content":[{"type":"text","text":"hi"}]}}' \
        '{"type":"stream_event","event":{"type":"message_stop"}}' \
        '{"type":"result","subtype":"success","usage":{"input_tokens":1,"output_tokens":2},` +
	`"total_cost_usd":0.001}';;
  esac
done
`

func newClaudeFixture(t *testing.T) *fixture { t.Helper(); return newClaudeFixtureAt(t, "") }

// newClaudeFixtureAt runs Claude sessions whose transcript is at transcript.
func newClaudeFixtureAt(t *testing.T, transcript string) *fixture {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the fake claude is a shell script")
	}
	f := newFixture(t)
	script := filepath.Join(t.TempDir(), "claude")
	if err := os.WriteFile(script, []byte(fakeClaudeScript), 0o700); err != nil { //nolint:gosec // test script
		t.Fatal(err)
	}
	f.service.deps.Claude = claudeScriptLauncher(script, transcript)
	return f
}

// claudeScriptLauncher runs sessions on a fake claude script.
func claudeScriptLauncher(script, transcript string) ClaudeLauncher {
	return func(ctx context.Context, launch ClaudeLaunch) (*claudestream.Session, error) {
		return claudestream.Open(ctx, claudestream.Options{
			SessionID: launch.SessionID, CWD: launch.CWD, Binary: script, Env: os.Environ(),
			Transcript: func() (string, error) { return transcript, nil }, UI: launch.UI,
		})
	}
}

func (f *fixture) startClaude(t *testing.T, id string) SessionSnapshot {
	t.Helper()
	snapshot, err := f.service.Start(t.Context(), nil, AgentSessionStartParams{
		Protocol: AgentSessionProtocol, SessionID: id, TabID: "tab-" + id, WorkspaceID: "w1", CWD: f.cwd,
		Agent: AgentClaude,
	})
	if err != nil {
		t.Fatal(err)
	}
	return snapshot
}

func TestClaudeSession_promptStreamsAndSettles(t *testing.T) {
	f := newClaudeFixture(t)
	snapshot := f.startClaude(t, "c1")
	if snapshot.Agent != AgentClaude || snapshot.PermissionMode != "default" {
		t.Fatalf("snapshot = %+v", snapshot)
	}
	sink := &recordingSink{}
	open, _ := f.service.lookup("c1")
	open.events.bind(sink, 0)
	result, err := f.service.Prompt(t.Context(), AgentSessionPromptParams{SessionID: "c1", Text: "hello"})
	if err != nil || result.Disposition != "started" {
		t.Fatalf("prompt = %+v, %v", result, err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for {
		if _, types := sink.delivered(); slices.Contains(types, "agent_settled") {
			want := []string{"message_start", "message_end", "agent_start", "turn_start", "message_start",
				"message_end", "turn_end", "agent_end", "agent_settled"}
			if !slices.Equal(types, want) {
				t.Fatalf("events %q, want %q", types, want)
			}
			break
		}
		if time.Now().After(deadline) {
			_, types := sink.delivered()
			t.Fatalf("no settle; events %q", types)
		}
		time.Sleep(5 * time.Millisecond)
	}
	stats, err := f.service.GetStats(t.Context(), AgentSessionRef{SessionID: "c1"})
	if err != nil || stats.Tokens.Output != 2 || stats.Tokens.CostUSD == nil {
		t.Fatalf("stats = %+v, %v", stats, err)
	}
}

func TestClaudeSession_listedActiveAsClaude(t *testing.T) {
	f := newClaudeFixture(t)
	f.startClaude(t, "c1")
	active, err := f.service.ListActive(t.Context())
	if err != nil || len(active.Sessions) != 1 || active.Sessions[0].Agent != AgentClaude {
		t.Fatalf("active = %+v, %v", active, err)
	}
}

func TestClaudeSession_startedTwiceAtOnceRunsOneProcess(t *testing.T) {
	f := newClaudeFixture(t)
	var launches atomic.Int32
	launch := f.service.deps.Claude
	release := make(chan struct{})
	f.service.deps.Claude = func(ctx context.Context, l ClaudeLaunch) (*claudestream.Session, error) {
		launches.Add(1)
		<-release
		return launch(ctx, l)
	}
	start := func() error {
		_, err := f.service.Start(t.Context(), nil, AgentSessionStartParams{
			Protocol: AgentSessionProtocol, SessionID: "c1", TabID: "c1", WorkspaceID: "w1", CWD: f.cwd,
			Agent: AgentClaude,
		})
		return err
	}
	results := make(chan error, 2)
	for range 2 {
		go func() { results <- start() }()
	}
	waitUntil(t, "the first launch", func() bool { return launches.Load() > 0 })
	time.Sleep(50 * time.Millisecond) // let the second start reach its wait
	close(release)
	var failed []error
	for range 2 {
		if err := <-results; err != nil {
			failed = append(failed, err)
		}
	}
	if len(failed) != 1 || reasonOf(t, failed[0]) != ReasonSessionExists {
		t.Fatalf("failed starts = %v, want one SESSION_EXISTS", failed)
	}
	if launches.Load() != 1 {
		t.Fatalf("launches = %d, want 1", launches.Load())
	}
}

func TestClaudeSession_startsAgainAfterAFailedStart(t *testing.T) {
	f := newClaudeFixture(t)
	launch := f.service.deps.Claude
	f.service.deps.Claude = func(context.Context, ClaudeLaunch) (*claudestream.Session, error) {
		return nil, errors.New("no claude")
	}
	_, err := f.service.Start(t.Context(), nil, AgentSessionStartParams{
		Protocol: AgentSessionProtocol, SessionID: "c1", TabID: "c1", WorkspaceID: "w1", CWD: f.cwd,
		Agent: AgentClaude,
	})
	if reasonOf(t, err) != ReasonAgentUnavailable {
		t.Fatalf("err = %v", err)
	}
	f.service.deps.Claude = launch
	f.startClaude(t, "c1")
}

func TestClaudeSession_refusesYsOnlyCalls(t *testing.T) {
	f := newClaudeFixture(t)
	f.startClaude(t, "c1")
	_, err := f.service.ContinueSubagent(t.Context(), AgentSessionContinueSubagentParams{
		SessionID: "c1", RunID: "r", Prompt: "p",
	})
	if reasonOf(t, err) != ReasonUnsupported {
		t.Fatalf("continueSubagent err = %v", err)
	}
}

func TestClaudeSession_toolApprovalWaitsForRespondUI(t *testing.T) {
	f := newClaudeFixture(t)
	f.startClaude(t, "c1")
	sink := &recordingSink{}
	open, _ := f.service.lookup("c1")
	open.events.bind(sink, 0)
	prompt := AgentSessionPromptParams{SessionID: "c1", Text: "needs approval"}
	if _, err := f.service.Prompt(t.Context(), prompt); err != nil {
		t.Fatal(err)
	}
	var pending *UIRequest
	waitUntil(t, "a pending question", func() bool {
		snapshot, _ := f.service.GetState(t.Context(), AgentSessionRef{SessionID: "c1"})
		pending = snapshot.PendingUIRequest
		return pending != nil
	})
	if pending.Question.Text != "Allow Claude to use Bash?" || pending.Question.Context != "ls" {
		t.Fatalf("pending = %+v", pending)
	}
	_, err := f.service.RespondUI(t.Context(), AgentSessionRespondUIParams{
		SessionID: "c1", RequestID: pending.RequestID, Answer: UIAnswer{Selections: []string{"Allow"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	waitUntil(t, "the turn to settle", func() bool {
		_, types := sink.delivered()
		return slices.Contains(types, "agent_settled")
	})
	_, types := sink.delivered()
	if !slices.Contains(types, "ui_request") || !slices.Contains(types, "ui_request_end") {
		t.Fatalf("events = %q", types)
	}
}

func TestSetPermissionMode(t *testing.T) {
	f := newClaudeFixture(t)
	f.startClaude(t, "c1")
	sink := &recordingSink{}
	open, _ := f.service.lookup("c1")
	open.events.bind(sink, 0)
	result, err := f.service.SetPermissionMode(t.Context(), AgentSessionSetPermissionModeParams{
		SessionID: "c1", Mode: "plan",
	})
	if err != nil || result.Mode != "plan" {
		t.Fatalf("set = %+v, %v", result, err)
	}
	snapshot, _ := f.service.GetState(t.Context(), AgentSessionRef{SessionID: "c1"})
	if snapshot.PermissionMode != "plan" {
		t.Fatalf("snapshot mode = %q", snapshot.PermissionMode)
	}
	waitUntil(t, "the mode event", func() bool {
		_, types := sink.delivered()
		return slices.Contains(types, "permission_mode_changed")
	})
	_, err = f.service.SetPermissionMode(t.Context(), AgentSessionSetPermissionModeParams{
		SessionID: "c1", Mode: "yolo",
	})
	if reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("unknown mode err = %v", err)
	}
	ys := newFixture(t)
	ys.start(t, "s1")
	_, err = ys.service.SetPermissionMode(t.Context(), AgentSessionSetPermissionModeParams{
		SessionID: "s1", Mode: "plan",
	})
	if reasonOf(t, err) != ReasonUnsupported {
		t.Fatalf("ys err = %v", err)
	}
}

func TestClaudeSession_switchesModelAndEffort(t *testing.T) {
	f := newClaudeFixture(t)
	snapshot := f.startClaude(t, "c1")
	if len(snapshot.Models) != 2 || snapshot.Model == nil || snapshot.Model.ID != "default" ||
		snapshot.Model.ContextWindow != 200000 ||
		!slices.Equal(snapshot.Unsupported, claudeUnsupported) {
		t.Fatalf("snapshot = %+v", snapshot)
	}
	wantCommands := []SessionCommand{{Name: "shout", Description: "Shout (project)", ArgumentHint: "<text>"}}
	wantSubagents := []SessionSubagent{{Name: "pirate", Description: "Talks like a pirate"}}
	if !slices.Equal(snapshot.Commands, wantCommands) || !slices.Equal(snapshot.Subagents, wantSubagents) {
		t.Fatalf("commands = %+v, subagents = %+v", snapshot.Commands, snapshot.Subagents)
	}
	sink := &recordingSink{}
	open, _ := f.service.lookup("c1")
	open.events.bind(sink, 0)
	result, err := f.service.SetModel(t.Context(), AgentSessionSetModelParams{
		SessionID: "c1", Model: ModelRef{Provider: claudestream.Provider, ID: "opus"},
	})
	levels := []string{"low", "high", "max"}
	if err != nil || result.Model.ID != "opus" || !slices.Equal(result.Model.ThinkingLevels, levels) {
		t.Fatalf("setModel = %+v, %v", result, err)
	}
	level, err := f.service.SetThinkingLevel(
		t.Context(),
		AgentSessionSetThinkingLevelParams{SessionID: "c1", Level: "max"},
	)
	if err != nil || level.Level != "max" {
		t.Fatalf("setThinkingLevel = %+v, %v", level, err)
	}
	_, err = f.service.SetThinkingLevel(
		t.Context(),
		AgentSessionSetThinkingLevelParams{SessionID: "c1", Level: "minimal"},
	)
	if reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("setThinkingLevel minimal err = %v", err)
	}
	if types := waitDelivered(t, sink, 2); !slices.Equal(types, []string{"model_changed", "thinking_level_changed"}) {
		t.Fatalf("events %q", types)
	}
	state, _ := f.service.GetState(t.Context(), AgentSessionRef{SessionID: "c1"})
	if state.Model == nil || state.Model.ID != "opus" || state.ThinkingLevel != "max" {
		t.Fatalf("state = %+v", state)
	}
}

func TestClaudeSession_compactReportsTheCompaction(t *testing.T) {
	f := newClaudeFixture(t)
	f.startClaude(t, "c1")
	sink := &recordingSink{}
	open, _ := f.service.lookup("c1")
	open.events.bind(sink, 0)
	result, err := f.service.Compact(t.Context(), AgentSessionCompactParams{SessionID: "c1"})
	if err != nil || result.TokensBefore != 900 || result.Summary != "Summary: hi" {
		t.Fatalf("compact = %+v, %v", result, err)
	}
	if types := waitDelivered(t, sink, 2); !slices.Equal(types, []string{"compaction_start", "compaction_end"}) {
		t.Fatalf("events %q", types)
	}
}

func TestClaudeSession_showsItsSubagentsReadOnly(t *testing.T) {
	dir := t.TempDir()
	sub := filepath.Join(dir, "c1", "subagents")
	if err := os.MkdirAll(sub, 0o700); err != nil {
		t.Fatal(err)
	}
	files := map[string]string{
		"agent-abc.meta.json": `{"agentType":"Explore","toolUseId":"toolu_1","finished":true}`,
		"agent-abc.jsonl": `{"type":"user","isSidechain":true,"uuid":"u1","timestamp":"2026-12-10T07:32:16.000Z",` +
			`"message":{"role":"user","content":"Look"}}` + "\n",
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(sub, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	f := newClaudeFixtureAt(t, filepath.Join(dir, "c1.jsonl"))
	f.startClaude(t, "c1")
	page, err := f.service.GetMessages(t.Context(), AgentSessionGetMessagesParams{SessionID: "c1"})
	if err != nil || len(page.Subagents) != 1 || page.Subagents[0].ToolCallID != "toolu_1" ||
		page.Subagents[0].Status != "completed" {
		t.Fatalf("getMessages = %+v, %v", page, err)
	}
	opened, err := f.service.OpenSubagent(t.Context(), nil, AgentSessionOpenSubagentParams{
		Protocol: AgentSessionProtocol, SessionID: "c1", ChildSessionID: "abc",
	})
	if err != nil || opened.Snapshot.ParentSessionID != "c1" || opened.Snapshot.Agent != AgentClaude ||
		!slices.Contains(opened.Snapshot.Unsupported, MethodAgentSessionPrompt) {
		t.Fatalf("openSubagent = %+v, %v", opened, err)
	}
	child, err := f.service.GetMessages(t.Context(), AgentSessionGetMessagesParams{SessionID: "abc"})
	if err != nil || len(child.Messages) != 1 {
		t.Fatalf("child messages = %+v, %v", child, err)
	}
	if _, err := f.service.Prompt(t.Context(), AgentSessionPromptParams{SessionID: "abc", Text: "x"}); err == nil {
		t.Fatal("prompt to a Claude sub-agent was accepted")
	}
	_, err = f.service.OpenSubagent(t.Context(), nil, AgentSessionOpenSubagentParams{
		Protocol: AgentSessionProtocol, SessionID: "c1", ChildSessionID: "nope",
	})
	if reasonOf(t, err) != ReasonSubagentNotFound {
		t.Fatalf("unknown sub-agent err = %v", err)
	}
	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: "c1"}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.service.lookup("abc"); err == nil || !strings.Contains(err.Error(), "abc") {
		t.Fatalf("sub-agent view still open after its parent stopped: %v", err)
	}
}

// waitDelivered waits until the sink got n events: the event log sends them
// on its own goroutine.
func waitDelivered(t *testing.T, sink *recordingSink, n int) []string {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		_, types := sink.delivered()
		if len(types) >= n || time.Now().After(deadline) {
			return types
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestStopBackgroundCommand(t *testing.T) {
	f := newClaudeFixture(t)
	f.startClaude(t, "c1")
	_, err := f.service.StopBackgroundCommand(t.Context(), AgentSessionStopBackgroundCommandParams{
		SessionID: "c1", TaskID: "nope",
	})
	if reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("unknown command err = %v", err)
	}
	ys := newFixture(t)
	ys.start(t, "s1")
	_, err = ys.service.StopBackgroundCommand(t.Context(), AgentSessionStopBackgroundCommandParams{
		SessionID: "s1", TaskID: "b1",
	})
	if reasonOf(t, err) != ReasonUnsupported {
		t.Fatalf("ys err = %v", err)
	}
}
