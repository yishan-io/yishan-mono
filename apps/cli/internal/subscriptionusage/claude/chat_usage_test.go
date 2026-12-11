package claude

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

// fullAnswer is a get_usage answer of Claude Code 2.1.346, cut to what matters.
const fullAnswer = `{"subscription_type":"max","rate_limits_available":true,"rate_limits":{
	"five_hour":{"utilization":14,"utilization_precise":13.2,"resets_at":"2026-12-11T22:59:59.703020+00:00"},
	"seven_day":{"utilization":1,"resets_at":"2026-12-15T02:00:00.463713+00:00"},
	"seven_day_opus":null,
	"limits":[
		{"kind":"session","percent":14,"resets_at":"2026-12-11T22:59:59.703020+00:00","scope":null},
		{"kind":"weekly_all","percent":1,"resets_at":"2026-12-15T02:00:00.463713+00:00","scope":null},
		{"kind":"weekly_scoped","percent":0,"resets_at":"2026-12-15T02:00:00+00:00",
			"scope":{"model":{"id":null,"display_name":"Fable"},"surface":null}},
		{"kind":"weekly_scoped","percent":3,"resets_at":null,"scope":{"model":null,"surface":"cowork"}}
	]}}`

// shortAnswer is the form Claude Code gives when asked many times in a row.
const shortAnswer = `{"rate_limits_available":true,"rate_limits":{
	"five_hour":{"utilization":20,"resets_at":"2026-12-11T23:00:00.000Z"},
	"seven_day":{"utilization":2,"resets_at":"2026-12-15T02:00:00.000Z"}}}`

var (
	sessionWindow = subscriptionusage.Window{
		Kind: subscriptionusage.WindowSession, UsedPercent: 14, ResetsAt: "2026-12-11T23:00:00Z", DurationMinutes: 300,
	}
	weeklyWindow = subscriptionusage.Window{
		Kind: subscriptionusage.WindowWeekly, UsedPercent: 1, ResetsAt: "2026-12-15T02:00:00Z", DurationMinutes: 10080,
	}
	fableWindow = subscriptionusage.Window{
		Kind: subscriptionusage.WindowWeekly, Model: "Fable", ResetsAt: "2026-12-15T02:00:00Z", DurationMinutes: 10080,
	}
)

func TestParseChatUsage_FullAnswer(t *testing.T) {
	now := time.Date(2026, 12, 11, 21, 0, 0, 0, time.UTC)
	reading, err := parseChatUsage(json.RawMessage(fullAnswer), now)
	if err != nil {
		t.Fatal(err)
	}
	want := []subscriptionusage.Window{sessionWindow, weeklyWindow, fableWindow}
	if !slices.Equal(reading.Windows, want) {
		t.Errorf("windows = %+v, want %+v", reading.Windows, want)
	}
	if reading.Partial || reading.Status != subscriptionusage.StatusOK || !reading.At.Equal(now) ||
		reading.Family != subscriptionusage.FamilyAnthropic || reading.Source != subscriptionusage.SourceClaudeChat {
		t.Errorf("reading = %+v", reading)
	}
}

func TestParseChatUsage_NoWindows(t *testing.T) {
	tests := []struct{ name, answer string }{
		{"API key", `{"subscription_type":null,"rate_limits_available":false,"rate_limits":null}`},
		{"not available but zeroed",
			`{"rate_limits_available":false,"rate_limits":{"five_hour":{"utilization":0,"resets_at":null}}}`},
		{"no limits", `{"rate_limits_available":true,"rate_limits":null}`},
		{"empty windows", `{"rate_limits_available":true,"rate_limits":{"five_hour":null,"seven_day":{}}}`},
		{"unknown shape", `[]`},
		{"no answer body", ``},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if reading, err := parseChatUsage(json.RawMessage(test.answer), time.Now()); err == nil {
				t.Errorf("reading = %+v, want an error", reading)
			}
		})
	}
}

// fakeChat answers usage asks and counts them.
type fakeChat struct {
	answer string
	err    error
	asks   atomic.Int32
}

func (c *fakeChat) ask(context.Context) (json.RawMessage, error) {
	c.asks.Add(1)
	return json.RawMessage(c.answer), c.err
}

func snapshotOf(t *testing.T, usage *subscriptionusage.Service) subscriptionusage.Snapshot {
	t.Helper()
	result, err := usage.List(context.Background())
	if err != nil || len(result.Snapshots) != 1 {
		t.Fatalf("snapshots = %+v, %v; want one", result.Snapshots, err)
	}
	return result.Snapshots[0]
}

func TestChatUsage_SharesOneAskAMinute(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		usage := subscriptionusage.NewService(subscriptionusage.Deps{})
		chats := NewChatUsage(usage)
		defer chats.Close()
		first, second, third := &fakeChat{answer: fullAnswer}, &fakeChat{}, &fakeChat{answer: shortAnswer}

		chats.TurnEnded(first.ask)
		synctest.Wait()
		if got := snapshotOf(t, usage).Windows; first.asks.Load() != 1 || !slices.Contains(got, sessionWindow) {
			t.Fatalf("asks = %d, windows = %+v; want the usage read at once", first.asks.Load(), got)
		}

		chats.TurnEnded(second.ask)
		chats.TurnEnded(third.ask)
		time.Sleep(chatAskInterval - time.Second)
		synctest.Wait()
		if second.asks.Load()+third.asks.Load() != 0 {
			t.Fatalf("asked again within %v", chatAskInterval)
		}
		time.Sleep(time.Second)
		synctest.Wait()
		if second.asks.Load() != 0 || third.asks.Load() != 1 {
			t.Fatalf("asks = %d and %d, want only the last chat asked", second.asks.Load(), third.asks.Load())
		}
		got := snapshotOf(t, usage).Windows
		if len(got) != 3 || got[0].UsedPercent != 20 || got[2] != fableWindow {
			t.Errorf("windows = %+v, want new usage and the Fable window kept", got)
		}
	})
}

// failedAsks are the asks that give no usage.
var failedAsks = []struct {
	name string
	ask  AskUsage
}{
	{"unsupported", (&fakeChat{err: errors.New("unsupported control request subtype: get_usage")}).ask},
	{"API key", (&fakeChat{answer: `{"rate_limits_available":false,"rate_limits":null}`}).ask},
	{"unanswered", func(ctx context.Context) (json.RawMessage, error) {
		<-ctx.Done()
		return nil, ctx.Err()
	}},
}

func TestChatUsage_FailureKeepsTheSnapshot(t *testing.T) {
	for _, test := range failedAsks {
		t.Run(test.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				usage := subscriptionusage.NewService(subscriptionusage.Deps{})
				chats := NewChatUsage(usage)
				defer chats.Close()
				chats.TurnEnded((&fakeChat{answer: fullAnswer}).ask)
				synctest.Wait()
				before := snapshotOf(t, usage)

				time.Sleep(chatAskInterval)
				chats.TurnEnded(test.ask)
				time.Sleep(chatAskTimeout)
				synctest.Wait()
				after := snapshotOf(t, usage)
				if !slices.Equal(after.Windows, before.Windows) || after.Status != before.Status ||
					after.CheckedAt != before.CheckedAt {
					t.Errorf("snapshot = %+v, want %+v", after, before)
				}

				time.Sleep(chatAskInterval)
				next := &fakeChat{answer: shortAnswer}
				chats.TurnEnded(next.ask)
				synctest.Wait()
				if next.asks.Load() != 1 {
					t.Error("a later turn did not ask again")
				}
			})
		})
	}
}

func TestChatUsage_AsksNothingWhenTurnedOff(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		usage := subscriptionusage.NewService(subscriptionusage.Deps{})
		chats := NewChatUsage(usage)
		defer chats.Close()
		chat := &fakeChat{answer: fullAnswer}

		usage.SetEnabled(false)
		chats.TurnEnded(chat.ask)
		synctest.Wait()
		if chat.asks.Load() != 0 {
			t.Fatal("asked while turned off")
		}

		usage.SetEnabled(true)
		chats.TurnEnded(chat.ask)
		synctest.Wait()
		chats.TurnEnded(chat.ask) // waits for the interval
		usage.SetEnabled(false)
		time.Sleep(chatAskInterval)
		synctest.Wait()
		if chat.asks.Load() != 1 {
			t.Errorf("asks = %d, want none after turning off", chat.asks.Load())
		}
	})
}

func TestChatUsage_CloseDropsTheDueAsk(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		chats := NewChatUsage(subscriptionusage.NewService(subscriptionusage.Deps{}))
		chat := &fakeChat{answer: fullAnswer}
		chats.TurnEnded(chat.ask)
		synctest.Wait()
		chats.TurnEnded(chat.ask)
		chats.Close()
		chats.TurnEnded(chat.ask)
		time.Sleep(2 * chatAskInterval)
		synctest.Wait()
		if chat.asks.Load() != 1 {
			t.Errorf("asks = %d, want none after Close", chat.asks.Load())
		}
	})
}
