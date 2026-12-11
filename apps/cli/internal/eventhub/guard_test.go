package eventhub_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"yishan/apps/cli/internal/eventhub"
)

// instantAction succeeds at once.
type instantAction struct{}

func (instantAction) Run(context.Context, eventhub.Rule, eventhub.Run) eventhub.Result {
	return eventhub.Result{Status: eventhub.RunSucceeded}
}

// guardHub is a test hub with a settable clock and a filter: the rule named
// "refuse" matches nothing and the filters of "unreadable" cannot be read.
type guardHub struct {
	*testHub
	now time.Time
}

func newGuardHub(t *testing.T) *guardHub {
	t.Helper()
	h := &guardHub{testHub: newTestHub(t), now: time.Date(2026, 12, 12, 9, 0, 0, 0, time.UTC)}
	h.hub = eventhub.New(eventhub.Deps{
		Store: h.store, NodeID: "node-1", Now: func() time.Time { return h.now },
		Actions: map[string]eventhub.Action{testAction: instantAction{}},
		Filters: map[string]eventhub.FilterFunc{
			"pr": func(rule eventhub.Rule, _ eventhub.Event) (bool, error) {
				if rule.ID == "unreadable" {
					return true, errors.New("bad filters")
				}
				return rule.ID != "refuse", nil
			},
		},
	})
	t.Cleanup(h.hub.Close)
	return h
}

// send ingests one event, waits for its run and returns "status" or
// "skipped:reason".
func (h *guardHub) send(t *testing.T, event eventhub.Event) string {
	t.Helper()
	run := onlyRun(t, h.ingest(t, event))
	if run.SkipReason != nil {
		return run.Status + ":" + *run.SkipReason
	}
	h.awaitFinished(t, run.ID)
	return run.Status
}

func TestIngest_AppliesFiltersToEventsForEveryRule(t *testing.T) {
	h := newGuardHub(t)
	for _, id := range []string{"accept", "refuse", "unreadable"} {
		h.rule(t, id, eventhub.StatusActive, testAction)
	}
	if run := onlyRun(t, h.ingest(t, eventhub.Event{Subject: "s", DedupeKey: "a"})); run.RuleID != "accept" {
		t.Fatalf("matched %s, want accept", run.RuleID)
	}
	if got := h.send(t, eventhub.Event{Subject: "s", RuleID: "refuse", DedupeKey: "b"}); got != eventhub.RunPending {
		t.Fatalf("addressed event = %s, want pending whatever the filters", got)
	}
}

func TestIngest_LoopGuardLimitsRunsPerRuleAndSubject(t *testing.T) {
	h := newGuardHub(t)
	h.rule(t, "rule", eventhub.StatusActive, testAction)
	const guarded = eventhub.RunSkipped + ":" + eventhub.SkipLoopGuard
	start := h.now
	for i, step := range []struct {
		after   time.Duration
		subject string
		want    string
	}{
		{0, "a", eventhub.RunPending},
		{time.Minute, "a", guarded},
		{time.Minute, "b", eventhub.RunPending}, // another subject
		{10 * time.Minute, "a", eventhub.RunPending},
		{20 * time.Minute, "a", eventhub.RunPending},
		{30 * time.Minute, "a", eventhub.RunPending},
		{40 * time.Minute, "a", eventhub.RunPending}, // the fifth of the day
		{60 * time.Minute, "a", guarded},
		{24 * time.Hour, "a", eventhub.RunPending}, // the first one has left the window
	} {
		h.now = start.Add(step.after)
		event := eventhub.Event{Subject: step.subject, DedupeKey: fmt.Sprintf("event-%d", i)}
		if got := h.send(t, event); got != step.want {
			t.Fatalf("event %d on %s after %s = %s, want %s", i, step.subject, step.after, got, step.want)
		}
	}
}

func TestIngest_LoopGuardLeavesAddressedEventsAlone(t *testing.T) {
	h := newGuardHub(t)
	h.rule(t, "rule", eventhub.StatusActive, testAction)
	for i, source := range []string{eventhub.SourceTest, eventhub.SourceManual, eventhub.SourceSchedule} {
		for attempt := range 2 {
			event := eventhub.Event{
				Source: source, Type: "x", Subject: "s", RuleID: "rule", DedupeKey: fmt.Sprintf("%d-%d", i, attempt),
			}
			if got := h.send(t, event); got != eventhub.RunPending {
				t.Fatalf("%s event %d = %s, want pending", source, attempt, got)
			}
		}
	}
	// Runs a person asked for do not use up the rule's own budget.
	if got := h.send(t, eventhub.Event{Subject: "s", DedupeKey: "outside"}); got != eventhub.RunPending {
		t.Fatalf("outside event after manual runs = %s, want pending", got)
	}
}
