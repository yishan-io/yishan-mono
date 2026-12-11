package schedule

import (
	"context"
	"errors"
	"testing"
	"time"

	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/eventhub/store"
	"yishan/apps/cli/internal/platform/sqlite"
)

type sourceHarness struct {
	source *Source
	store  *store.Hub
	now    time.Time
	ticks  []eventhub.Event
}

func newSourceHarness(t *testing.T) *sourceHarness {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	h := &sourceHarness{store: store.NewHub(database), now: time.Date(2026, 11, 28, 10, 0, 30, 0, time.UTC)}
	source, err := New(Deps{
		Store: h.store, NodeID: "node-1", Now: func() time.Time { return h.now },
		Ingest: func(_ context.Context, event eventhub.Event) (eventhub.Ingested, error) {
			h.ticks = append(h.ticks, event)
			return eventhub.Ingested{}, nil
		},
	})
	if err != nil {
		t.Fatalf("new source: %v", err)
	}
	h.source = source
	return h
}

// rule stores an active schedule rule whose next occurrence is cursor.
func (h *sourceHarness) rule(t *testing.T, id, cron, catchUp string, cursor time.Time) {
	t.Helper()
	config := `{"cron":"` + cron + `","timezone":"UTC","catchUp":"` + catchUp + `"}`
	rule := eventhub.Rule{
		ID: id, ProjectID: "project-1", NodeID: "node-1", Name: id, Status: eventhub.StatusActive,
		TriggerSource: eventhub.SourceSchedule, TriggerType: eventhub.TypeScheduleDue,
		TriggerConfig: []byte(config), ActionKind: "agent_run",
	}
	var cursorText string
	if !cursor.IsZero() {
		cursorText = eventhub.FormatTime(cursor)
	}
	if err := h.store.CreateRule(context.Background(), rule, cursorText); err != nil {
		t.Fatalf("create rule: %v", err)
	}
}

func (h *sourceHarness) cursor(t *testing.T, id string) string {
	t.Helper()
	state, err := h.store.RuleState(context.Background(), id)
	if err != nil || state.Cursor == nil {
		t.Fatalf("rule %s cursor: %#v, %v", id, state.Cursor, err)
	}
	return *state.Cursor
}

func TestClaim_ClaimsOnceWithinTheWindow(t *testing.T) {
	h := newSourceHarness(t)
	due := time.Date(2026, 11, 28, 10, 1, 0, 0, time.UTC)
	h.rule(t, "rule", "* * * * *", CatchUpNone, due)
	ctx := context.Background()
	if _, err := h.source.claim(ctx, "rule", due); !errors.Is(err, ErrClaimRejected) {
		t.Fatalf("claim before due = %v, want rejected", err)
	}
	h.now = due.Add(10 * time.Second)
	next, err := h.source.claim(ctx, "rule", due)
	if err != nil || !next.Equal(due.Add(time.Minute)) {
		t.Fatalf("claim = %s, %v; want %s", next, err, due.Add(time.Minute))
	}
	if len(h.ticks) != 1 || h.ticks[0].DedupeKey != "schedule:rule:2026-11-28T10:01:00.000Z" ||
		h.ticks[0].OccurredAt != "2026-11-28T10:01:00.000Z" || h.ticks[0].RuleID != "rule" {
		t.Fatalf("ticks = %#v", h.ticks)
	}
	if _, err := h.source.claim(ctx, "rule", due); !errors.Is(err, ErrClaimRejected) {
		t.Fatalf("second claim = %v, want rejected", err)
	}
	h.now = next.Add(2 * time.Minute)
	if _, err := h.source.claim(ctx, "rule", next); !errors.Is(err, ErrClaimRejected) {
		t.Fatalf("claim past the window = %v, want rejected", err)
	}
}

func TestSnapshot_FastForwardsOverdueRulesUnlessProtected(t *testing.T) {
	h := newSourceHarness(t)
	due := h.now.Truncate(time.Hour).Add(time.Hour)
	h.rule(t, "overdue", "0 * * * *", CatchUpNone, due)
	h.rule(t, "protected", "0 * * * *", CatchUpNone, due)
	h.now = h.now.Add(3 * time.Hour)
	occurrences, err := h.source.snapshot(context.Background(), []Occurrence{{RuleID: "protected", Due: due}})
	if err != nil {
		t.Fatalf("snapshot: %v", err)
	}
	byID := map[string]time.Time{}
	for _, occurrence := range occurrences {
		byID[occurrence.RuleID] = occurrence.Due
	}
	if !byID["overdue"].After(h.now) || h.cursor(t, "overdue") != eventhub.FormatTime(byID["overdue"]) {
		t.Fatalf("overdue rule must move to a future occurrence, got %v", byID["overdue"])
	}
	if !byID["protected"].Equal(due) {
		t.Fatalf("protected rule must keep its occurrence, got %v", byID["protected"])
	}
	if len(h.ticks) != 0 {
		t.Fatalf("catch-up none sent %#v", h.ticks)
	}
}

func TestSnapshot_CatchesUpTheLatestMissedOccurrenceOnce(t *testing.T) {
	h := newSourceHarness(t)
	h.rule(t, "rule", "0 * * * *", CatchUpLatest, h.now.Truncate(time.Hour).Add(time.Hour)) // 11:00
	h.now = time.Date(2026, 11, 28, 14, 20, 0, 0, time.UTC)                                 // missed 11, 12, 13, 14
	for range 2 {
		if _, err := h.source.snapshot(context.Background(), nil); err != nil {
			t.Fatalf("snapshot: %v", err)
		}
	}
	if len(h.ticks) != 1 || h.ticks[0].OccurredAt != "2026-11-28T14:00:00.000Z" {
		t.Fatalf("ticks = %#v, want one for 14:00", h.ticks)
	}
	if got := h.cursor(t, "rule"); got != "2026-11-28T15:00:00.000Z" {
		t.Fatalf("cursor = %s, want 15:00", got)
	}
}

func TestSnapshot_GivesARuleWithoutACursorItsNextOccurrence(t *testing.T) {
	h := newSourceHarness(t)
	h.rule(t, "rule", "0 * * * *", CatchUpLatest, time.Time{})
	occurrences, err := h.source.snapshot(context.Background(), nil)
	if err != nil || len(occurrences) != 1 || eventhub.FormatTime(occurrences[0].Due) != "2026-11-28T11:00:00.000Z" {
		t.Fatalf("snapshot = %#v, %v", occurrences, err)
	}
	if got := h.cursor(t, "rule"); got != "2026-11-28T11:00:00.000Z" || len(h.ticks) != 0 {
		t.Fatalf("cursor = %s, ticks = %#v", got, h.ticks)
	}
}

type doneAction struct{}

func (doneAction) Run(context.Context, eventhub.Rule, eventhub.Run) eventhub.Result {
	return eventhub.Result{Status: eventhub.RunSucceeded}
}

func TestClaim_StartsOneScheduleRunThroughTheHub(t *testing.T) {
	h := newSourceHarness(t)
	hub := eventhub.New(eventhub.Deps{
		Store: h.store, NodeID: "node-1", Actions: map[string]eventhub.Action{"agent_run": doneAction{}},
	})
	t.Cleanup(hub.Close)
	h.source.deps.Ingest = hub.Ingest
	due := time.Date(2026, 11, 28, 10, 1, 0, 0, time.UTC)
	h.rule(t, "rule", "* * * * *", CatchUpNone, due)
	h.now = due.Add(time.Second)
	if _, err := h.source.claim(context.Background(), "rule", due); err != nil {
		t.Fatalf("claim: %v", err)
	}
	if _, err := hub.Ingest(context.Background(), Tick("rule", due)); err != nil {
		t.Fatalf("replay tick: %v", err)
	}
	hub.Close()
	runs, err := h.store.ListRuns(context.Background(), "rule", 10)
	if err != nil || len(runs) != 1 || runs[0].Source != eventhub.SourceSchedule ||
		runs[0].OccurredAt != "2026-11-28T10:01:00.000Z" {
		t.Fatalf("runs = %#v, %v; want one schedule run at 10:01", runs, err)
	}
	state, _ := h.store.RuleState(context.Background(), "rule")
	if state.LastFiredAt == nil || *state.LastFiredAt != "2026-11-28T10:01:00.000Z" {
		t.Fatalf("last fired = %v, want 10:01", state.LastFiredAt)
	}
}
