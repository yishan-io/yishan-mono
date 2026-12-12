package eventhub

import "slices"

// decide applies the rule switch, the own-work check and the
// skip-while-running policy to one rule matched by event. isBusy reports that
// the rule still runs for the same subject. It returns the new run's status
// and skip reason.
//
// A manual or test run is asked for by a person: it runs whatever the
// rule's status and even while another run is in flight. It still counts
// as running, so a schedule tick during it is skipped.
//
// Only events addressed to one rule (schedule ticks) are skipped while it
// runs. Two events from outside are two things that happened, even on one
// subject, so each of them runs.
func decide(rule Rule, event Event, isBusy bool) (status string, skipReason string) {
	if event.Source == SourceManual || event.Source == SourceTest {
		return RunPending, ""
	}
	if rule.Status != StatusActive {
		return RunSkipped, SkipInactive
	}
	if slices.Contains(event.OriginRuleIDs, rule.ID) {
		return RunSkipped, SkipOwnWork
	}
	if event.RuleID != "" && isBusy {
		return RunSkipped, SkipStillRunning
	}
	return RunPending, ""
}
