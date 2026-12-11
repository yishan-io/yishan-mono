package github_test

import (
	"context"
	"reflect"
	"testing"
	"time"

	"yishan/apps/cli/internal/automation/sources/github"
	gh "yishan/apps/cli/internal/github"
)

func online() bool { return true }

func at(minutesAgo int) time.Time { return testNow.Add(-time.Duration(minutesAgo) * time.Minute) }

func TestCatchUp_RedeliversWhatNeverArrivedOldestFirst(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	h.receive(t, "pull_request", "known", delivery("octo", "opened", pullRequest("fix", "")))
	h.github.deliveries = []gh.Delivery{ // newest first, as GitHub lists them
		{ID: 9, GUID: "later-ok", DeliveredAt: at(10), StatusCode: 202},
		{ID: 8, GUID: "too-large", DeliveredAt: at(15), StatusCode: 413},
		{ID: 7, GUID: "twice", DeliveredAt: at(20), StatusCode: 503},
		{ID: 6, GUID: "known", DeliveredAt: at(25), StatusCode: 503},
		{ID: 5, GUID: "timeout", DeliveredAt: at(30), StatusCode: 0},
		{ID: 4, GUID: "later-ok", DeliveredAt: at(40), StatusCode: 503},
		{ID: 3, GUID: "twice", DeliveredAt: at(50), StatusCode: 503},
	}
	github.NewCatchUp(h.service, online).Pass()
	if want := []int64{5, 7}; !reflect.DeepEqual(h.github.redelivered, want) {
		t.Fatalf("redelivered %v, want %v", h.github.redelivered, want)
	}
	if want := testNow.Add(-72 * time.Hour); !h.github.since.Equal(want) {
		t.Fatalf("first pass read since %s, want %s", h.github.since, want)
	}
	github.NewCatchUp(h.service, online).Pass()
	if want := testNow.Add(-5 * time.Minute); !h.github.since.Equal(want) {
		t.Fatalf("second pass read since %s, want %s", h.github.since, want)
	}
}

func TestCatchUp_LeavesTheRestForTheNextPass(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	for i := range 60 {
		h.github.deliveries = append(h.github.deliveries, gh.Delivery{
			ID: int64(i), GUID: string(rune('A' + i)), DeliveredAt: at(i + 10), StatusCode: 503,
		})
	}
	github.NewCatchUp(h.service, online).Pass()
	if got := h.github.redelivered; len(got) != 50 || got[0] != 59 || got[49] != 10 {
		t.Fatalf("redelivered %v, want the 50 oldest", got)
	}
	github.NewCatchUp(h.service, online).Pass()
	if want := at(9 + 10); !h.github.since.Equal(want) {
		t.Fatalf("next pass read since %s, want %s", h.github.since, want)
	}
}

func TestCatchUp_AFailedRedeliveryIsTriedAgain(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	h.github.deliveries = []gh.Delivery{
		{ID: 2, GUID: "b", DeliveredAt: at(10), StatusCode: 503},
		{ID: 1, GUID: "a", DeliveredAt: at(20), StatusCode: 503},
	}
	h.github.redeliverErr = map[int64]error{1: notFound()}
	github.NewCatchUp(h.service, online).Pass()
	if !reflect.DeepEqual(h.github.redelivered, []int64{2}) {
		t.Fatalf("redelivered %v, want the other one", h.github.redelivered)
	}
	if cursor, err := h.events.Cursor(context.Background(), github.Source, testRepo); err != nil || cursor != "" {
		t.Fatalf("cursor = %q, %v; want none", cursor, err)
	}
}

func TestCatchUp_OneFailingRepositoryDoesNotStopTheOthers(t *testing.T) {
	h := newHarness(t)
	h.projects = append(h.projects, github.Project{ID: "project-0", Repo: "aaa/first"}) // its deliveries fail
	if _, err := h.service.Install(context.Background(), github.RepoParams{Repo: "aaa/first"}); err != nil {
		t.Fatalf("install: %v", err)
	}
	h.install(t)
	h.github.deliveries = []gh.Delivery{{ID: 1, GUID: "a", DeliveredAt: at(10), StatusCode: 503}}
	github.NewCatchUp(h.service, online).Pass()
	if len(h.github.redelivered) != 1 {
		t.Fatalf("redelivered %v, want 1", h.github.redelivered)
	}
}

func TestCatchUp_WaitsForTheRelay(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	github.NewCatchUp(h.service, func() bool { return false }).Pass()
	if !h.github.since.IsZero() {
		t.Fatal("read the deliveries without a relay")
	}
}

func TestCatchUp_RecordsHowTheWebhookIsDoing(t *testing.T) {
	for name, tc := range map[string]struct {
		prepare func(h *harness)
		want    github.State
	}{
		"delivered":                {func(h *harness) { h.github.response = 202 }, github.StateActive},
		"last delivery failed":     {func(h *harness) { h.github.response = 503 }, github.StateFailing},
		"turned off":               {func(h *harness) { h.github.isOff = true }, github.StateFailing},
		"gone":                     {func(h *harness) { clear(h.github.hooks) }, github.StateFailing},
		"GitHub cannot be reached": {func(h *harness) { h.github.err = noNetwork() }, github.StateActive},
	} {
		h := newHarness(t)
		h.install(t)
		tc.prepare(h)
		github.NewCatchUp(h.service, online).Pass()
		hook := h.hook(t)
		if hook.State != tc.want || (hook.LastError != "") != (tc.want == github.StateFailing) {
			t.Errorf("%s: %s (%q), want %s", name, hook.State, hook.LastError, tc.want)
		}
		if tc.want == github.StateFailing {
			h.receive(t, "ping", "g", delivery("octo", "", `"zen":"z"`))
			if hook := h.hook(t); hook.State != github.StateActive || hook.LastError != "" {
				t.Errorf("%s: after a delivery %s (%q), want active", name, hook.State, hook.LastError)
			}
		}
	}
}

func TestCatchUp_RunsWhenWokenAndStopsWithTheDaemon(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	passes := make(chan struct{}, 8)
	catchUp := github.NewCatchUp(h.service, func() bool {
		passes <- struct{}{}
		return false
	})
	if err := catchUp.Start(); err != nil {
		t.Fatalf("start: %v", err)
	}
	for _, what := range []string{"the start", "the wake-up"} {
		select {
		case <-passes:
		case <-time.After(5 * time.Second):
			t.Fatalf("no pass after %s", what)
		}
		if what == "the start" {
			catchUp.Wake()
		}
	}
	catchUp.Close()
	catchUp.Wake() // must not block
}
