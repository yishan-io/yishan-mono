package automation_test

import (
	"context"
	"strings"
	"testing"
	"time"

	domain "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"
)

func TestRunNow_RecordsTheRunsSession(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "session", Cron: nineDaily})
	run := runOnce(t, h, job)
	if run.Status != domain.RunSucceeded || run.SessionID == nil || *run.SessionID != "session-"+run.ID {
		t.Fatalf("expected a succeeded run with its session, got %#v", run)
	}
}

func TestRunNow_LeavesTheSessionEmptyForAgentsWithoutOne(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	if run := runOnce(t, h, job); run.SessionID != nil {
		t.Fatalf("expected no session, got %q", *run.SessionID)
	}
}

func TestRunNow_FailsARunPastTheTimeout(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "slow", Cron: nineDaily, TimeoutSeconds: 1})
	started := time.Now()
	run := runOnce(t, h, job)
	if elapsed := time.Since(started); elapsed > 5*time.Second {
		t.Fatalf("the run outlived its timeout: %s", elapsed)
	}
	if run.Status != domain.RunFailed || *run.ErrorCode != "AGENT_TIMEOUT" || *run.ResponseBody != "so far" ||
		!strings.Contains(*run.ErrorMessage, "1s") || *run.SessionID != "session-"+run.ID {
		t.Fatalf("expected a timed-out run keeping its output and session, got %#v", run)
	}
}

func TestCreate_DefaultsToTheYishanAgentAndFiveMinutes(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	if agent := job.Action.AgentRun; agent.AgentKind != "ys" || agent.TimeoutSeconds != 300 {
		t.Fatalf("expected ys with a 300s timeout, got %q %d", agent.AgentKind, agent.TimeoutSeconds)
	}
	stored, err := h.svc.Get(context.Background(), rpc.AutomationRefParams{AutomationID: job.ID})
	if err != nil || stored.Action.AgentRun.TimeoutSeconds != 300 {
		t.Fatalf("stored = %#v, %v", stored, err)
	}
}

func TestUpdate_ChangesTheTimeout(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	req := rpc.AutomationUpdateParams{AutomationID: job.ID, Action: &rpc.AutomationActionPatch{
		AgentRun: &rpc.AutomationAgentRunPatch{TimeoutSeconds: new(900)},
	}}
	updated, err := h.svc.Update(context.Background(), req)
	if err != nil || updated.Action.AgentRun.TimeoutSeconds != 900 {
		t.Fatalf("update timeout: %#v, %v", updated, err)
	}
}

func TestCreate_RejectsInvalidAgentsAndTimeouts(t *testing.T) {
	cases := []struct {
		name string
		sp   spec
	}{
		{"unknown agent", spec{AgentKind: "nope"}},
		{"negative timeout", spec{TimeoutSeconds: -1}},
		{"timeout over a day", spec{TimeoutSeconds: 24*60*60 + 1}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			h := newHarness(t)
			tc.sp.Name, tc.sp.Prompt, tc.sp.Cron = "Job", "p", nineDaily
			if _, err := h.svc.Create(context.Background(), tc.sp.params()); err == nil {
				t.Fatal("expected the job to be rejected")
			}
		})
	}
}

func TestCreate_AcceptsEveryAgent(t *testing.T) {
	for _, kind := range []string{"ys", "pi", "claude"} {
		h := newHarness(t)
		job := h.create(
			t,
			spec{Name: "J", AgentKind: kind, Prompt: "p", Cron: nineDaily},
		)
		if job.Action.AgentRun.AgentKind != kind {
			t.Fatalf("agent kind = %q, want %q", job.Action.AgentRun.AgentKind, kind)
		}
	}
}

func TestRunNow_ReportsAnUnavailableAgent(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "unavailable", Cron: nineDaily})
	if run := runOnce(t, h, job); run.Status != domain.RunFailed ||
		*run.ErrorCode != "AGENT_UNAVAILABLE" {
		t.Fatalf("expected an unavailable agent failure, got %#v", run)
	}
}

func TestRunNow_RecordsTheAgentTheRunRan(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "session", Cron: nineDaily, AgentKind: "claude"})
	run := runOnce(t, h, job)
	if run.AgentKind == nil || *run.AgentKind != "claude" {
		t.Fatalf("expected the run to record claude, got %#v", run.AgentKind)
	}
}

func TestDelete_RemovesTheRunsAndEvents(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	runOnce(t, h, job)
	h.hub.Close() // the run's goroutine has returned
	if _, err := h.svc.Delete(context.Background(), rpc.AutomationRefParams{AutomationID: job.ID}); err != nil {
		t.Fatalf("delete: %v", err)
	}
	for _, table := range []string{"hub_rules", "hub_runs", "hub_events", "hub_cursors"} {
		var count int
		if err := h.database.QueryRow(`SELECT COUNT(*) FROM ` + table).Scan(&count); err != nil || count != 0 {
			t.Fatalf("%s rows = %d, %v; want 0", table, count, err)
		}
	}
}

func TestListRuns_IncludesSkippedRunsWithTheirEvent(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	if _, err := h.svc.SetStatus(context.Background(), rpc.AutomationSetStatusParams{
		AutomationID: job.ID, Status: domain.StatusPaused,
	}); err != nil {
		t.Fatalf("pause: %v", err)
	}
	if _, err := h.hub.Ingest(context.Background(), eventhub.Event{
		Source: "schedule", Type: "schedule.due", Subject: job.ID, RuleID: job.ID,
		DedupeKey: "schedule:" + job.ID + ":t", OccurredAt: "2026-11-28T09:00:00.000Z",
	}); err != nil {
		t.Fatalf("ingest: %v", err)
	}
	runs, err := h.svc.ListRuns(context.Background(), rpc.AutomationListRunsParams{AutomationID: job.ID})
	if err != nil || len(runs) != 1 {
		t.Fatalf("runs = %#v, %v", runs, err)
	}
	run := runs[0]
	if run.Status != domain.RunSkipped || run.SkipReason == nil || *run.SkipReason != "inactive" ||
		run.Event.Source != "schedule" || run.Event.OccurredAt != "2026-11-28T09:00:00.000Z" ||
		string(run.Event.Payload) != "{}" {
		t.Fatalf("unexpected skipped run: %#v", run)
	}
}

func TestTest_ReplaysARecentEventWithItsVariables(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, spec{Name: "Job", Prompt: "look at {{event.title}} ({{event.source}})", Cron: nineDaily})
	if _, err := h.database.Exec(`INSERT INTO hub_events (id, source, type, subject, rule_id, dedupe_key, payload,
		occurred_at, received_at) VALUES
		('broadcast', 'schedule', 'schedule.due', 'thing', NULL, 'k1', '{"title":"Fix"}', '2026-11-27T00:00:00.000Z',
		 '2026-11-27T00:00:00.000Z'),
		('addressed', 'schedule', 'schedule.due', 'thing', 'x', 'k2', '{}', '2026-11-27T01:00:00.000Z',
		 '2026-11-27T01:00:00.000Z')`); err != nil {
		t.Fatalf("seed events: %v", err)
	}
	events, err := h.svc.RecentEvents(context.Background(), rpc.AutomationListRunsParams{AutomationID: job.ID})
	if err != nil || len(events) != 1 || events[0].ID != "broadcast" {
		t.Fatalf("recent events = %#v, %v", events, err)
	}
	started, err := h.svc.Test(context.Background(), rpc.AutomationTestParams{AutomationID: job.ID,
		EventID: "broadcast"})
	if err != nil {
		t.Fatalf("test: %v", err)
	}
	run := waitForRun(t, h, job.ID, started.Run.ID)
	if run.Event.Source != "test" || run.Event.Type != "schedule.due" || run.Event.Subject != "thing" ||
		run.Event.ReplayOf == nil || *run.Event.ReplayOf != "broadcast" ||
		*run.Prompt != `look at "Fix" (test)` || run.Status != domain.RunSucceeded {
		t.Fatalf("unexpected test run: %#v", run)
	}
	again, err := h.svc.Test(context.Background(), rpc.AutomationTestParams{AutomationID: job.ID,
		EventID: "broadcast"})
	if err != nil || again.Run.ID == started.Run.ID {
		t.Fatalf("a second replay must start a new run: %#v, %v", again, err)
	}
	if _, err := h.svc.Test(context.Background(), rpc.AutomationTestParams{AutomationID: job.ID,
		EventID: "addressed"}); err == nil {
		t.Fatal("expected an event addressed to one rule to be refused")
	}
}
