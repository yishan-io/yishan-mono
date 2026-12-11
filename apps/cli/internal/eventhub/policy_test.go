package eventhub

import "testing"

func TestDecide(t *testing.T) {
	schedule := Event{Source: SourceSchedule, RuleID: "rule"}
	test := Event{Source: SourceTest, RuleID: "rule"}
	idle, busy := Activity{}, Activity{Busy: true}
	short := Activity{ShortRuns: loopGuardShortLimit, LongRuns: loopGuardShortLimit}
	long := Activity{LongRuns: loopGuardLongLimit}
	manual := Event{Source: SourceManual, RuleID: "rule"}
	outside := Event{Source: "outside"}
	for _, tc := range []struct {
		name       string
		status     string
		event      Event
		activity   Activity
		wantStatus string
		wantReason string
	}{
		{"active and idle runs", StatusActive, schedule, idle, RunPending, ""},
		{"active and busy skips", StatusActive, schedule, busy, RunSkipped, SkipStillRunning},
		{"paused skips", StatusPaused, schedule, idle, RunSkipped, SkipInactive},
		{"disabled skips before busy", StatusDisabled, schedule, busy, RunSkipped, SkipInactive},
		{"manual runs a paused rule", StatusPaused, manual, idle, RunPending, ""},
		{"manual runs while busy", StatusActive, manual, busy, RunPending, ""},
		{"an outside event runs", StatusActive, outside, Activity{LongRuns: loopGuardLongLimit - 1}, RunPending, ""},
		{"a second outside event in the short window skips", StatusActive, outside, short, RunSkipped, SkipLoopGuard},
		{"too many outside events in a day skip", StatusActive, outside, long, RunSkipped, SkipLoopGuard},
		{"a schedule tick is not guarded", StatusActive, schedule, short, RunPending, ""},
		{"a manual run is not guarded", StatusActive, manual, short, RunPending, ""},
		{"a test run is not guarded", StatusActive, test, long, RunPending, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			status, reason := decide(Rule{Status: tc.status}, tc.event, tc.activity)
			if status != tc.wantStatus || reason != tc.wantReason {
				t.Fatalf("decide = %s/%s, want %s/%s", status, reason, tc.wantStatus, tc.wantReason)
			}
		})
	}
}
