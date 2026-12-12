package eventhub_test

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"yishan/apps/cli/internal/eventhub"
)

// instantAction succeeds at once.
type instantAction struct{}

func (instantAction) Run(context.Context, eventhub.Rule, eventhub.Run) eventhub.Result {
	return eventhub.Result{Status: eventhub.RunSucceeded}
}

// guardHub is a test hub with a filter: the rule named "refuse" matches
// nothing and the filters of "unreadable" cannot be read.
type guardHub struct{ *testHub }

func newGuardHub(t *testing.T) *guardHub {
	t.Helper()
	h := &guardHub{testHub: newTestHub(t)}
	h.hub = eventhub.New(eventhub.Deps{
		Store: h.store, NodeID: "node-1",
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

func TestIngest_RunsEveryOutsideEventOfASubject(t *testing.T) {
	h := newGuardHub(t)
	h.rule(t, "rule", eventhub.StatusActive, testAction)
	for i := range 12 {
		event := eventhub.Event{Subject: "a", DedupeKey: fmt.Sprintf("event-%d", i)}
		if got := h.send(t, event); got != eventhub.RunPending {
			t.Fatalf("event %d = %s, want pending", i, got)
		}
	}
}

func TestIngest_ARuleSkipsItsOwnWork(t *testing.T) {
	h := newGuardHub(t)
	h.rule(t, "rule", eventhub.StatusActive, testAction)
	own := eventhub.Event{Subject: "a", DedupeKey: "own", OriginRuleIDs: []string{"rule"}}
	if got, want := h.send(t, own), eventhub.RunSkipped+":"+eventhub.SkipOwnWork; got != want {
		t.Fatalf("own work = %s, want %s", got, want)
	}
}

func TestIngest_LimitsAnEventToItsProjects(t *testing.T) {
	h := newGuardHub(t)
	h.rule(t, "rule", eventhub.StatusActive, testAction) // of project-1
	for project, want := range map[string]int{"project-1": 1, "project-2": 0} {
		runs := h.ingest(t, eventhub.Event{Subject: "s", DedupeKey: project, ProjectIDs: []string{project}})
		if len(runs) != want {
			t.Errorf("an event of %s started %d runs, want %d", project, len(runs), want)
		}
	}
}
