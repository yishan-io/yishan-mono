package eventhub

// decide applies the rule switch and the skip-while-running policy to one
// rule matched by event. busy reports a pending or running run of the rule
// for the same subject. It returns the new run's status and skip reason.
//
// A manual or test run is asked for by a person: it runs whatever the
// rule's status and even while another run is in flight. It still counts
// as running, so a schedule tick during it is skipped.
func decide(rule Rule, event Event, busy bool) (status string, skipReason string) {
	if event.Source == SourceManual || event.Source == SourceTest {
		return RunPending, ""
	}
	if rule.Status != StatusActive {
		return RunSkipped, SkipInactive
	}
	if busy {
		return RunSkipped, SkipStillRunning
	}
	return RunPending, ""
}
