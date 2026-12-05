package delegation

import "testing"

func TestRuns_ReplaysStartsAndFinishesInStartOrder(t *testing.T) {
	log := &memoryLog{}
	usage := &Usage{Input: 10, Output: 5, TotalTokens: 15, CostUSD: 0.01}
	mustRecord(t, RecordStart(log, start("a")))
	mustRecord(t, RecordStart(log, start("b")))
	mustRecord(t, log.AppendEntry("unrelated", map[string]string{"runId": "a"}))
	mustRecord(t, RecordFinish(log, Finish{RunID: "b", Status: StatusFailed, Cause: CauseTimeout, Summary: "slow"}))
	mustRecord(t, RecordFinish(log, Finish{RunID: "a", Status: StatusCompleted, Summary: "found it", Usage: usage}))

	runs, err := Runs(t.Context(), log, nil)
	mustRecord(t, err)
	if len(runs) != 2 || runs[0].RunID != "a" || runs[1].RunID != "b" {
		t.Fatalf("runs = %+v", runs)
	}
	a, b := runs[0], runs[1]
	if a.Start != start("a") || a.Status != StatusCompleted || a.Summary != "found it" || *a.Usage != *usage {
		t.Fatalf("a = %+v", a)
	}
	if !a.FinishedAt.After(a.StartedAt) {
		t.Fatalf("a finished at %v, started at %v", a.FinishedAt, a.StartedAt)
	}
	if b.Status != StatusFailed || b.Cause != CauseTimeout || b.Summary != "slow" {
		t.Fatalf("b = %+v", b)
	}
}

func TestRuns_UnfinishedRunIsRunningOnlyWhileTheDaemonRunsIt(t *testing.T) {
	log := &memoryLog{}
	mustRecord(t, RecordStart(log, start("live")))
	mustRecord(t, RecordStart(log, start("lost")))

	runs, err := Runs(t.Context(), log, func(runID string) bool { return runID == "live" })
	mustRecord(t, err)
	if runs[0].Status != StatusRunning || runs[0].Cause != "" {
		t.Fatalf("live = %+v", runs[0])
	}
	if runs[1].Status != StatusCancelled || runs[1].Cause != CauseDaemonShutdown {
		t.Fatalf("lost = %+v", runs[1])
	}
}

func TestRuns_IgnoresStrayRecords(t *testing.T) {
	log := &memoryLog{}
	mustRecord(t, RecordFinish(log, Finish{RunID: "orphan", Status: StatusCompleted}))
	mustRecord(t, RecordStart(log, start("a")))
	mustRecord(t, RecordStart(log, Start{RunID: "a", Role: "duplicate"}))
	mustRecord(t, RecordFinish(log, Finish{RunID: "a", Status: StatusCompleted, Summary: "first"}))
	mustRecord(t, RecordFinish(log, Finish{RunID: "a", Status: StatusFailed, Summary: "second"}))
	mustRecord(t, log.AppendEntry(RecordType, "not an object"))
	mustRecord(t, log.AppendEntry(RecordType, map[string]string{"event": "started"}))

	runs, err := Runs(t.Context(), log, nil)
	mustRecord(t, err)
	if len(runs) != 1 || runs[0].Role != "explore" || runs[0].Status != StatusCompleted || runs[0].Summary != "first" {
		t.Fatalf("runs = %+v", runs)
	}
}
