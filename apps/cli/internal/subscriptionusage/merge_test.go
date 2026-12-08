package subscriptionusage

import (
	"slices"
	"testing"
	"time"
)

var (
	mergeT0        = time.Date(2026, 12, 8, 2, 0, 0, 0, time.UTC)
	sessionWindows = []Window{{Kind: WindowSession, UsedPercent: 10}}
)

func okReading(at time.Time, used float64) Reading {
	return Reading{
		Family: FamilyAnthropic, Source: SourceClaudeStatusLine, Status: StatusOK, At: at,
		Windows: []Window{{Kind: WindowSession, UsedPercent: used}},
	}
}

func TestApply_NewerReadingWins(t *testing.T) {
	first, changed := apply(Snapshot{}, okReading(mergeT0, 10))
	if !changed || first.ObservedAt != FormatTime(mergeT0) || first.Windows[0].UsedPercent != 10 {
		t.Fatalf("first = %+v, changed=%v", first, changed)
	}
	second, changed := apply(first, okReading(mergeT0.Add(time.Minute), 20))
	if !changed || second.Windows[0].UsedPercent != 20 {
		t.Errorf("second = %+v, changed=%v", second, changed)
	}
}

func TestApply_DropsOlderReading(t *testing.T) {
	current, _ := apply(Snapshot{}, okReading(mergeT0, 10))
	next, changed := apply(current, okReading(mergeT0.Add(-time.Second), 99))
	if changed || next.Windows[0].UsedPercent != 10 {
		t.Errorf("older reading applied: %+v", next)
	}
}

func TestApply_SameContentOnlyMovesTimes(t *testing.T) {
	current, _ := apply(Snapshot{}, okReading(mergeT0, 10))
	next, changed := apply(current, okReading(mergeT0.Add(time.Minute), 10))
	if changed {
		t.Error("a reading that changes only the times was reported as a change")
	}
	if next.ObservedAt != FormatTime(mergeT0.Add(time.Minute)) || next.CheckedAt != next.ObservedAt {
		t.Errorf("times not moved: %+v", next)
	}
}

func TestApply_FailureKeepsWindows(t *testing.T) {
	current, _ := apply(Snapshot{}, okReading(mergeT0, 10))
	failedAt := mergeT0.Add(time.Minute)
	next, changed := apply(current, Reading{
		Family: FamilyAnthropic, Source: SourceClaudeUsageCommand, Status: StatusFailed, Message: "boom", At: failedAt,
	})
	if !changed || next.Status != StatusFailed || next.Message != "boom" {
		t.Fatalf("next = %+v, changed=%v", next, changed)
	}
	if next.Windows[0].UsedPercent != 10 || next.ObservedAt != FormatTime(mergeT0) {
		t.Errorf("failure lost the windows: %+v", next)
	}
	if next.CheckedAt != FormatTime(failedAt) || next.Source != SourceClaudeStatusLine {
		t.Errorf("check time or source wrong: %+v", next)
	}
}

func TestApply_PartialReadingKeepsOtherWindows(t *testing.T) {
	model := Window{Kind: WindowWeekly, Model: "Fable", UsedPercent: 4}
	current, _ := apply(Snapshot{}, Reading{
		Family: FamilyAnthropic, Source: SourceClaudeUsageCommand, Status: StatusOK, At: mergeT0,
		Windows: []Window{{Kind: WindowSession, UsedPercent: 10}, {Kind: WindowWeekly, UsedPercent: 2}, model},
	})
	next, _ := apply(current, Reading{
		Family: FamilyAnthropic, Source: SourceClaudeStatusLine, Status: StatusOK, At: mergeT0.Add(time.Minute),
		Windows: []Window{{Kind: WindowSession, UsedPercent: 23}, {Kind: WindowWeekly, UsedPercent: 3}}, Partial: true,
	})
	want := []Window{{Kind: WindowSession, UsedPercent: 23}, {Kind: WindowWeekly, UsedPercent: 3}, model}
	if !slices.Equal(next.Windows, want) {
		t.Errorf("windows = %+v, want %+v", next.Windows, want)
	}
	full, _ := apply(next, Reading{
		Family: FamilyAnthropic, Source: SourceClaudeUsageCommand, Status: StatusOK, At: mergeT0.Add(2 * time.Minute),
		Windows: []Window{{Kind: WindowSession, UsedPercent: 24}},
	})
	if len(full.Windows) != 1 {
		t.Errorf("a full reading kept old windows: %+v", full.Windows)
	}
}

func TestApply_KeepsCreditsAndPlanAReadingLacks(t *testing.T) {
	current := Snapshot{
		Family: FamilyOpenAI, Plan: "pro", Credits: &Credits{HasCredits: true, Balance: "5"},
		Windows: sessionWindows, ObservedAt: FormatTime(mergeT0),
	}
	next, _ := apply(current, Reading{
		Family: FamilyOpenAI, Source: SourceAgentResponse, Status: StatusOK, At: mergeT0.Add(time.Minute),
		Windows: []Window{{Kind: WindowSession, UsedPercent: 30}},
	})
	if next.Plan != "pro" || next.Credits == nil || next.Credits.Balance != "5" {
		t.Errorf("plan or credits lost: %+v", next)
	}
}

func TestApply_BalanceReading(t *testing.T) {
	reading := Reading{
		Family: FamilyDeepSeek, Source: SourceDeepSeekBalanceAPI, Status: StatusOK, At: mergeT0,
		Balance: &Balance{Available: true, Currencies: []CurrencyBalance{{Currency: "USD", Total: "3.10"}}},
	}
	first, changed := apply(Snapshot{}, reading)
	if !changed || first.Balance == nil || first.ObservedAt != FormatTime(mergeT0) || first.Windows == nil {
		t.Fatalf("first = %+v, changed=%v", first, changed)
	}

	failed, changed := apply(first, Reading{Family: FamilyDeepSeek, Status: StatusFailed, At: mergeT0.Add(time.Minute)})
	if !changed || failed.Balance == nil || failed.Balance.Currencies[0].Total != "3.10" {
		t.Errorf("failed check dropped the balance: %+v", failed)
	}

	spent := reading
	spent.At = mergeT0.Add(2 * time.Minute)
	spent.Balance = &Balance{Available: false, Currencies: []CurrencyBalance{{Currency: "USD", Total: "0.00"}}}
	next, changed := apply(failed, spent)
	if !changed || next.Balance.Available || next.Status != StatusOK {
		t.Errorf("next = %+v, changed=%v", next, changed)
	}
}
