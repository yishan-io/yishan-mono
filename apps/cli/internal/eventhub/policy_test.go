package eventhub

import "testing"

func TestDecide(t *testing.T) {
	schedule := Event{Source: SourceSchedule, RuleID: "rule"}
	test := Event{Source: SourceTest, RuleID: "rule"}
	const idle, busy = false, true
	manual := Event{Source: SourceManual, RuleID: "rule"}
	outside := Event{Source: "outside"}
	ownWork := Event{Source: "outside", OriginRuleIDs: []string{"other", "rule"}}
	othersWork := Event{Source: "outside", OriginRuleIDs: []string{"other"}}
	for _, tc := range []struct {
		name       string
		status     string
		event      Event
		isBusy     bool
		wantStatus string
		wantReason string
	}{
		{"active and idle runs", StatusActive, schedule, idle, RunPending, ""},
		{"active and busy skips", StatusActive, schedule, busy, RunSkipped, SkipStillRunning},
		{"paused skips", StatusPaused, schedule, idle, RunSkipped, SkipInactive},
		{"disabled skips before busy", StatusDisabled, schedule, busy, RunSkipped, SkipInactive},
		{"manual runs a paused rule", StatusPaused, manual, idle, RunPending, ""},
		{"manual runs while busy", StatusActive, manual, busy, RunPending, ""},
		{"a test run while busy runs", StatusActive, test, busy, RunPending, ""},
		{"an outside event runs while busy", StatusActive, outside, busy, RunPending, ""},
		{"own work skips", StatusActive, ownWork, idle, RunSkipped, SkipOwnWork},
		{"another rule's work runs", StatusActive, othersWork, idle, RunPending, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			status, reason := decide(Rule{ID: "rule", Status: tc.status}, tc.event, tc.isBusy)
			if status != tc.wantStatus || reason != tc.wantReason {
				t.Fatalf("decide = %s/%s, want %s/%s", status, reason, tc.wantStatus, tc.wantReason)
			}
		})
	}
}
