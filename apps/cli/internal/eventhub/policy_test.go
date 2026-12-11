package eventhub

import "testing"

func TestDecide(t *testing.T) {
	schedule := Event{Source: SourceSchedule}
	manual := Event{Source: SourceManual}
	for _, tc := range []struct {
		name       string
		status     string
		event      Event
		busy       bool
		wantStatus string
		wantReason string
	}{
		{"active and idle runs", StatusActive, schedule, false, RunPending, ""},
		{"active and busy skips", StatusActive, schedule, true, RunSkipped, SkipStillRunning},
		{"paused skips", StatusPaused, schedule, false, RunSkipped, SkipInactive},
		{"disabled skips before busy", StatusDisabled, schedule, true, RunSkipped, SkipInactive},
		{"manual runs a paused rule", StatusPaused, manual, false, RunPending, ""},
		{"manual runs while busy", StatusActive, manual, true, RunPending, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			status, reason := decide(Rule{Status: tc.status}, tc.event, tc.busy)
			if status != tc.wantStatus || reason != tc.wantReason {
				t.Fatalf("decide = %s/%s, want %s/%s", status, reason, tc.wantStatus, tc.wantReason)
			}
		})
	}
}
