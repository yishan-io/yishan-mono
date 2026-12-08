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
	first, what := apply(Snapshot{}, okReading(mergeT0, 10))
	if what != changeContent || first.ObservedAt != FormatTime(mergeT0) || first.Windows[0].UsedPercent != 10 {
		t.Fatalf("first = %+v, change=%v", first, what)
	}
	second, what := apply(first, okReading(mergeT0.Add(time.Minute), 20))
	if what != changeContent || second.Windows[0].UsedPercent != 20 {
		t.Errorf("second = %+v, change=%v", second, what)
	}
}

func TestApply_DropsOlderReading(t *testing.T) {
	current, _ := apply(Snapshot{}, okReading(mergeT0, 10))
	next, what := apply(current, okReading(mergeT0.Add(-time.Second), 99))
	if what != changeNone || next.Windows[0].UsedPercent != 10 {
		t.Errorf("older reading applied: %+v", next)
	}
}

func TestApply_SameContentMovesReadTime(t *testing.T) {
	current, _ := apply(Snapshot{}, okReading(mergeT0, 10))
	next, what := apply(current, okReading(mergeT0.Add(time.Minute), 10))
	if what != changeReadTime {
		t.Errorf("change = %v, want changeReadTime", what)
	}
	if next.ObservedAt != FormatTime(mergeT0.Add(time.Minute)) || next.CheckedAt != next.ObservedAt {
		t.Errorf("times not moved: %+v", next)
	}
}

func TestApply_RepeatedFailureMovesOnlyCheckTime(t *testing.T) {
	failed := Reading{Family: FamilyAnthropic, Status: StatusFailed, Message: "boom", At: mergeT0}
	current, _ := apply(Snapshot{}, failed)
	failed.At = mergeT0.Add(time.Minute)
	next, what := apply(current, failed)
	if what != changeNone || next.CheckedAt != FormatTime(failed.At) {
		t.Errorf("next = %+v, change=%v", next, what)
	}
}

func TestApply_FailureKeepsWindows(t *testing.T) {
	current, _ := apply(Snapshot{}, okReading(mergeT0, 10))
	failedAt := mergeT0.Add(time.Minute)
	next, what := apply(current, Reading{
		Family: FamilyAnthropic, Source: SourceClaudeUsageCommand, Status: StatusFailed, Message: "boom", At: failedAt,
	})
	if what != changeContent || next.Status != StatusFailed || next.Message != "boom" {
		t.Fatalf("next = %+v, change=%v", next, what)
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
	first, what := apply(Snapshot{}, reading)
	if what != changeContent || first.Balance == nil || first.ObservedAt != FormatTime(mergeT0) ||
		first.Windows == nil {
		t.Fatalf("first = %+v, change=%v", first, what)
	}

	failed, what := apply(first, Reading{Family: FamilyDeepSeek, Status: StatusFailed, At: mergeT0.Add(time.Minute)})
	if what != changeContent || failed.Balance == nil || failed.Balance.Currencies[0].Total != "3.10" {
		t.Errorf("failed check dropped the balance: %+v", failed)
	}

	spent := reading
	spent.At = mergeT0.Add(2 * time.Minute)
	spent.Balance = &Balance{Available: false, Currencies: []CurrencyBalance{{Currency: "USD", Total: "0.00"}}}
	next, what := apply(failed, spent)
	if what != changeContent || next.Balance.Available || next.Status != StatusOK {
		t.Errorf("next = %+v, change=%v", next, what)
	}
}
