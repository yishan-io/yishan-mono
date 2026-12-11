package eventhub

import "time"

// The loop guard: how often a rule may run for one subject. An action can
// cause the same kind of event again (an agent pushes, the push triggers the
// rule), which skip-while-running does not stop once the action has ended.
const (
	loopGuardShortWindow = 10 * time.Minute
	loopGuardShortLimit  = 1
	loopGuardLongWindow  = 24 * time.Hour
	loopGuardLongLimit   = 5
)

// decide applies the rule switch, the skip-while-running policy and the loop
// guard to one rule matched by event. activity is what the rule did for the
// same subject before. It returns the new run's status and skip reason.
//
// A manual or test run is asked for by a person: it runs whatever the
// rule's status and even while another run is in flight. It still counts
// as running, so a schedule tick during it is skipped.
//
// The loop guard is for events from outside. An event addressed to one rule
// (a schedule tick, a manual or test run) is not subject to it.
func decide(rule Rule, event Event, activity Activity) (status string, skipReason string) {
	if event.Source == SourceManual || event.Source == SourceTest {
		return RunPending, ""
	}
	if rule.Status != StatusActive {
		return RunSkipped, SkipInactive
	}
	if activity.Busy {
		return RunSkipped, SkipStillRunning
	}
	if event.RuleID == "" &&
		(activity.ShortRuns >= loopGuardShortLimit || activity.LongRuns >= loopGuardLongLimit) {
		return RunSkipped, SkipLoopGuard
	}
	return RunPending, ""
}
