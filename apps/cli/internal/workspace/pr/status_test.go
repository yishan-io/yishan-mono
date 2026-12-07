package pr

import (
	"testing"

	"yishan/apps/cli/internal/github"
)

func TestStatus_ReportsWhenPullRequestsBecomeUnreadableAndReadableAgain(t *testing.T) {
	fixture := newScheduleFixture(t)
	var events []StatusChangedEvent
	fixture.tracker.onStatusChanged = func(event StatusChangedEvent) { events = append(events, event) }
	fixture.openPullRequest("SUCCESS")
	fixture.tracker.refreshAndSchedule(fixture.ws)
	if len(events) != 0 || fixture.tracker.Status(fixture.ws.ID) != nil {
		t.Fatalf("a readable workspace has no status, got %+v", events)
	}

	fixture.github.err = &github.Failure{Kind: github.FailureNotLoggedIn, Message: "run gh auth login"}
	fixture.probeRound()
	fixture.probeRound() // the same failure again is not news
	if len(events) != 1 || events[0].Status == nil || events[0].Status.Kind != "not-logged-in" {
		t.Fatalf("expected one not-logged-in event, got %+v", events)
	}
	if status := fixture.tracker.Status(fixture.ws.ID); status == nil || status.Message != "run gh auth login" {
		t.Fatalf("Status = %+v", status)
	}

	fixture.github.err = &github.Failure{Kind: github.FailureNotFound}
	fixture.probeRound() // a missing pull request is looked up again, not shown
	fixture.github.err = nil
	fixture.probeRound()
	if len(events) != 2 || events[1].Status != nil || fixture.tracker.Status(fixture.ws.ID) != nil {
		t.Fatalf("expected the status cleared once, got %+v", events)
	}
}
