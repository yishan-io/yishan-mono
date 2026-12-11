package eventhub_test

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"time"

	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/eventhub/store"
	"yishan/apps/cli/internal/platform/sqlite"
)

const testAction = "test_action"

// blockingAction runs until its run is released, reporting each start.
type blockingAction struct {
	started chan string
	release chan struct{}
}

func (a blockingAction) Run(
	ctx context.Context, _ eventhub.Rule, run eventhub.Run,
) eventhub.Result {
	a.started <- run.ID
	select {
	case <-a.release:
		return eventhub.Result{Status: eventhub.RunSucceeded, ResponseBody: "done"}
	case <-ctx.Done():
		return eventhub.Result{Status: eventhub.RunFailed, ErrorMessage: ctx.Err().Error()}
	}
}

type testHub struct {
	hub      *eventhub.Hub
	store    *store.Hub
	database *sql.DB
	action   blockingAction
}

func newTestHub(t *testing.T) *testHub {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	h := &testHub{
		store: store.NewHub(database), database: database,
		action: blockingAction{started: make(chan string, 8), release: make(chan struct{})},
	}
	h.hub = eventhub.New(eventhub.Deps{
		Store: h.store, NodeID: "node-1", Actions: map[string]eventhub.Action{testAction: h.action},
	})
	t.Cleanup(h.hub.Close)
	return h
}

func (h *testHub) rule(t *testing.T, id, status, actionKind string) {
	t.Helper()
	rule := eventhub.Rule{
		ID: id, ProjectID: "project-1", NodeID: "node-1", Name: id, Status: status,
		TriggerSource: "pr", TriggerType: "pr.happened", ActionKind: actionKind,
	}
	if err := h.store.CreateRule(context.Background(), rule, ""); err != nil {
		t.Fatalf("create rule: %v", err)
	}
}

func (h *testHub) ingest(t *testing.T, event eventhub.Event) []eventhub.Run {
	t.Helper()
	if event.Source == "" {
		event.Source, event.Type = "pr", "pr.happened"
	}
	ingested, err := h.hub.Ingest(context.Background(), event)
	if err != nil {
		t.Fatalf("ingest %s: %v", event.DedupeKey, err)
	}
	return ingested.Runs
}

func (h *testHub) awaitStart(t *testing.T) string {
	t.Helper()
	select {
	case runID := <-h.action.started:
		return runID
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for a run to start")
	}
	return ""
}

// awaitFinished waits for a run to finish and returns "status:error_code".
func (h *testHub) awaitFinished(t *testing.T, runID string) string {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		var outcome sql.NullString
		if err := h.database.QueryRow(`SELECT status || ':' || COALESCE(error_code, '') FROM hub_runs
			WHERE id = ? AND finished_at IS NOT NULL`, runID).Scan(&outcome); err == nil {
			return outcome.String
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("run %s did not finish", runID)
	return ""
}

func onlyRun(t *testing.T, runs []eventhub.Run) eventhub.Run {
	t.Helper()
	if len(runs) != 1 {
		t.Fatalf("runs = %#v, want one", runs)
	}
	return runs[0]
}

func TestIngest_ReplayedEventStartsNoSecondRun(t *testing.T) {
	h := newTestHub(t)
	h.rule(t, "rule", eventhub.StatusActive, testAction)
	event := eventhub.Event{Subject: "s", RuleID: "rule", DedupeKey: "delivery-1"}
	run := onlyRun(t, h.ingest(t, event))
	h.awaitStart(t)
	event.Source, event.Type = "pr", "pr.happened"
	replayed, err := h.hub.Ingest(context.Background(), event)
	if err != nil || !replayed.Duplicate || len(replayed.Runs) != 0 {
		t.Fatalf("replay = %#v, %v; want a duplicate without runs", replayed, err)
	}
	close(h.action.release)
	if got := h.awaitFinished(t, run.ID); got != "succeeded:" {
		t.Fatalf("run = %q, want succeeded", got)
	}
	var count int
	if err := h.database.QueryRow(`SELECT COUNT(*) FROM hub_runs`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("runs = %d, %v; want 1", count, err)
	}
}

func TestIngest_SkipsWhileTheRuleRunsForTheSameSubject(t *testing.T) {
	h := newTestHub(t)
	h.rule(t, "rule", eventhub.StatusActive, testAction)
	first := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "pr-1", RuleID: "rule", DedupeKey: "a"}))
	h.awaitStart(t)

	second := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "pr-1", RuleID: "rule", DedupeKey: "b"}))
	if second.Status != eventhub.RunSkipped || *second.SkipReason != eventhub.SkipStillRunning {
		t.Fatalf("second run = %#v, want skipped while running", second)
	}
	other := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "pr-2", RuleID: "rule", DedupeKey: "c"}))
	if other.Status != eventhub.RunPending {
		t.Fatalf("other subject = %#v, want pending", other)
	}
	h.awaitStart(t)
	close(h.action.release)
	if got := h.awaitFinished(t, first.ID); got != "succeeded:" {
		t.Fatalf("first run = %q, want succeeded", got)
	}
}

func TestIngest_ManualRunIgnoresTheSwitchButCountsAsRunning(t *testing.T) {
	h := newTestHub(t)
	h.rule(t, "rule", eventhub.StatusPaused, testAction)
	tick := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "rule", RuleID: "rule", DedupeKey: "tick-1"}))
	if tick.Status != eventhub.RunSkipped || *tick.SkipReason != eventhub.SkipInactive {
		t.Fatalf("tick of a paused rule = %#v, want skipped", tick)
	}
	manual := onlyRun(t, h.ingest(t, eventhub.Event{
		Source: eventhub.SourceManual, Type: eventhub.TypeManualRun, Subject: "rule", RuleID: "rule",
		DedupeKey: "manual-1",
	}))
	if manual.Status != eventhub.RunPending {
		t.Fatalf("manual run = %#v, want pending", manual)
	}
	h.awaitStart(t)
	if _, err := h.database.Exec(`UPDATE hub_rules SET status = 'active'`); err != nil {
		t.Fatalf("resume: %v", err)
	}
	during := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "rule", RuleID: "rule", DedupeKey: "tick-2"}))
	if during.Status != eventhub.RunSkipped || *during.SkipReason != eventhub.SkipStillRunning {
		t.Fatalf("tick during a manual run = %#v, want skipped", during)
	}
	close(h.action.release)
}

func TestIngest_MatchesActiveRulesOfTheSourceWhenNotAddressed(t *testing.T) {
	h := newTestHub(t)
	h.rule(t, "active", eventhub.StatusActive, testAction)
	h.rule(t, "paused", eventhub.StatusPaused, testAction)
	run := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "s", DedupeKey: "broadcast"}))
	if run.RuleID != "active" {
		t.Fatalf("matched %s, want active", run.RuleID)
	}
	h.awaitStart(t)
	close(h.action.release)
}

func TestIngest_RequiresADedupeKey(t *testing.T) {
	h := newTestHub(t)
	_, err := h.hub.Ingest(context.Background(), eventhub.Event{Source: "pr", Type: "pr.happened"})
	if !errors.Is(err, eventhub.ErrMissingDedupeKey) {
		t.Fatalf("err = %v, want ErrMissingDedupeKey", err)
	}
}

func TestIngest_FailsARunWhoseActionIsMissing(t *testing.T) {
	h := newTestHub(t)
	h.rule(t, "rule", eventhub.StatusActive, "unknown_action")
	run := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "s", RuleID: "rule", DedupeKey: "k"}))
	if got := h.awaitFinished(t, run.ID); got != "failed:ACTION_UNAVAILABLE" {
		t.Fatalf("run = %q, want failed:ACTION_UNAVAILABLE", got)
	}
}

func TestStart_FailsUnfinishedRuns(t *testing.T) {
	h := newTestHub(t)
	h.rule(t, "rule", eventhub.StatusActive, testAction)
	run := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "s", RuleID: "rule", DedupeKey: "k"}))
	h.awaitStart(t)
	h.hub.Close() // the canceled run records its own failure
	if _, err := h.database.Exec(`UPDATE hub_runs SET status = 'running'`); err != nil {
		t.Fatalf("simulate a crash: %v", err)
	}
	restarted := eventhub.New(eventhub.Deps{Store: h.store, NodeID: "node-1"})
	if err := restarted.Start(); err != nil {
		t.Fatalf("start: %v", err)
	}
	var code string
	if err := h.database.QueryRow(`SELECT status || ':' || error_code FROM hub_runs WHERE id = ?`, run.ID).
		Scan(&code); err != nil || code != "failed:DAEMON_INTERRUPTED" {
		t.Fatalf("run = %q, %v; want failed:DAEMON_INTERRUPTED", code, err)
	}
}
