package scheduledjob_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/rpc"
	domain "yishan/apps/cli/internal/scheduledjob"
)

func TestRunNow_RecordsTheRunsSession(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "session", CronExpression: "0 9 * * *"})
	run := runOnce(t, h, job)
	if run.Status != domain.RunSucceeded || run.SessionID == nil || *run.SessionID != "session-"+run.ID {
		t.Fatalf("expected a succeeded run with its session, got %#v", run)
	}
}

func TestRunNow_LeavesTheSessionEmptyForAgentsWithoutOne(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	if run := runOnce(t, h, job); run.SessionID != nil {
		t.Fatalf("expected no session, got %q", *run.SessionID)
	}
}

func TestRunNow_FailsARunPastTheJobsTimeout(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{
		Name: "Job", Prompt: "slow", CronExpression: "0 9 * * *", TimeoutSeconds: 1,
	})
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
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	if job.AgentKind != "ys" || job.TimeoutSeconds != 300 {
		t.Fatalf("expected ys with a 300s timeout, got %q %d", job.AgentKind, job.TimeoutSeconds)
	}
	stored, err := h.svc.Get(context.Background(), rpc.ScheduledJobRefParams{JobID: job.ID})
	if err != nil || stored.TimeoutSeconds != 300 {
		t.Fatalf("stored timeout = %d, %v", stored.TimeoutSeconds, err)
	}
}

func TestUpdate_ChangesTheTimeout(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	req := rpc.ScheduledJobUpdateParams{JobID: job.ID, TimeoutSeconds: new(900)}
	updated, err := h.svc.Update(context.Background(), req)
	if err != nil || updated.TimeoutSeconds != 900 {
		t.Fatalf("update timeout: %d, %v", updated.TimeoutSeconds, err)
	}
}

func TestCreate_RejectsInvalidAgentsAndTimeouts(t *testing.T) {
	cases := []struct {
		name string
		req  rpc.ScheduledJobCreateParams
	}{
		{"unknown agent", rpc.ScheduledJobCreateParams{AgentKind: "nope"}},
		{"negative timeout", rpc.ScheduledJobCreateParams{TimeoutSeconds: -1}},
		{"timeout over a day", rpc.ScheduledJobCreateParams{TimeoutSeconds: 24*60*60 + 1}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			h := newHarness(t)
			tc.req.ProjectID, tc.req.Name, tc.req.Prompt, tc.req.CronExpression = "project-1", "Job", "p", "0 9 * * *"
			if _, err := h.svc.Create(context.Background(), tc.req); err == nil {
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
			rpc.ScheduledJobCreateParams{Name: "J", AgentKind: kind, Prompt: "p", CronExpression: "0 9 * * *"},
		)
		if job.AgentKind != kind {
			t.Fatalf("agent kind = %q, want %q", job.AgentKind, kind)
		}
	}
}

func TestRunNow_ReportsAnUnavailableAgent(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "unavailable", CronExpression: "0 9 * * *"})
	if run := runOnce(t, h, job); run.Status != domain.RunFailed ||
		*run.ErrorCode != "AGENT_UNAVAILABLE" {
		t.Fatalf("expected an unavailable agent failure, got %#v", run)
	}
}

func TestRunNow_RecordsTheAgentTheRunRan(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{
		Name: "Job", Prompt: "session", CronExpression: "0 9 * * *", AgentKind: "claude",
	})
	run := runOnce(t, h, job)
	if run.AgentKind == nil || *run.AgentKind != "claude" {
		t.Fatalf("expected the run to record claude, got %#v", run.AgentKind)
	}
}

func TestDelete_RemovesTheJobsRunsAndEvents(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	runOnce(t, h, job)
	h.hub.Close() // the run's goroutine has returned
	if _, err := h.svc.Delete(context.Background(), rpc.ScheduledJobRefParams{JobID: job.ID}); err != nil {
		t.Fatalf("delete: %v", err)
	}
	for _, table := range []string{"hub_rules", "hub_runs", "hub_events", "hub_cursors"} {
		var count int
		if err := h.database.QueryRow(`SELECT COUNT(*) FROM ` + table).Scan(&count); err != nil || count != 0 {
			t.Fatalf("%s rows = %d, %v; want 0", table, count, err)
		}
	}
}
