package service

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"slices"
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
	`"response":{"current_permission_mode":"default"}}}\n' "$id";;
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

func newClaudeFixture(t *testing.T) *fixture {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the fake claude is a shell script")
	}
	f := newFixture(t)
	script := filepath.Join(t.TempDir(), "claude")
	if err := os.WriteFile(script, []byte(fakeClaudeScript), 0o700); err != nil { //nolint:gosec // test script
		t.Fatal(err)
	}
	f.service.deps.Claude = func(ctx context.Context, launch ClaudeLaunch) (*claudestream.Session, error) {
		return claudestream.Open(ctx, claudestream.Options{
			SessionID: launch.SessionID, CWD: launch.CWD, Binary: script, Env: os.Environ(),
			Transcript: func() (string, error) { return "", nil },
		})
	}
	return f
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

func TestClaudeSession_refusesYsOnlyCalls(t *testing.T) {
	f := newClaudeFixture(t)
	f.startClaude(t, "c1")
	_, err := f.service.SetModel(t.Context(), AgentSessionSetModelParams{SessionID: "c1"})
	if reasonOf(t, err) != ReasonUnsupported {
		t.Fatalf("setModel err = %v", err)
	}
	_, err = f.service.StartSubagent(t.Context(), AgentSessionStartSubagentParams{
		SessionID: "c1", Role: "r", Prompt: "p",
	})
	if reasonOf(t, err) != ReasonUnsupported {
		t.Fatalf("startSubagent err = %v", err)
	}
	_, err = f.service.Compact(t.Context(), AgentSessionCompactParams{SessionID: "c1"})
	if reasonOf(t, err) != ReasonUnsupported {
		t.Fatalf("compact err = %v", err)
	}
}

func TestClaudeSession_stopAndWorkspaceCleanupEndTheProcess(t *testing.T) {
	f := newClaudeFixture(t)
	f.startClaude(t, "c1")
	f.startClaude(t, "c2")
	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: "c1"}); err != nil {
		t.Fatal(err)
	}
	if err := f.service.BeginWorkspaceCleanup(t.Context(), "w1"); err != nil {
		t.Fatal(err)
	}
	f.service.FinishWorkspaceCleanup("w1")
	if active, _ := f.service.ListActive(t.Context()); len(active.Sessions) != 0 {
		t.Fatalf("active after cleanup = %+v", active)
	}
}

func TestClaudeStart_withoutLauncherIsUnavailable(t *testing.T) {
	f := newFixture(t)
	_, err := f.service.Start(t.Context(), nil, AgentSessionStartParams{
		Protocol: AgentSessionProtocol, SessionID: "c1", TabID: "t", WorkspaceID: "w1", CWD: f.cwd,
		Agent: AgentClaude,
	})
	if reasonOf(t, err) != ReasonAgentUnavailable {
		t.Fatalf("err = %v", err)
	}
}

func TestListSessions_rejectsUnknownAgent(t *testing.T) {
	f := newFixture(t)
	_, err := f.service.ListSessions(t.Context(), AgentSessionListSessionsParams{CWD: f.cwd, Agent: "nope"})
	if reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("err = %v", err)
	}
}
