package subscriptionusage

import (
	"context"
	"path/filepath"
	"sync"
	"testing"
	"time"

	eventbus "yishan/apps/cli/internal/events"
)

type recordedEvents struct {
	mu     sync.Mutex
	events []eventbus.Event
}

func (r *recordedEvents) Publish(event eventbus.Event) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.events = append(r.events, event)
}

func (r *recordedEvents) count() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.events)
}

// fakePoller returns readings at the time it is polled and counts polls.
type fakePoller struct {
	family Family
	used   float64
	polls  int
}

func (p *fakePoller) Poll(_ context.Context, now time.Time) Reading {
	p.polls++
	return Reading{
		Family: p.family, Source: SourceClaudeUsageCommand, Status: StatusOK, At: now,
		Windows: []Window{{Kind: WindowSession, UsedPercent: p.used}},
	}
}

type testClock struct{ now time.Time }

func (c *testClock) Now() time.Time { return c.now }

func newTestService(t *testing.T, events Publisher) (*Service, *testClock, *fakePoller) {
	t.Helper()
	clock := &testClock{now: time.Date(2026, 12, 8, 2, 0, 0, 0, time.UTC)}
	claude := &fakePoller{family: FamilyAnthropic, used: 30}
	service := NewService(Deps{
		Events: events, StatePath: filepath.Join(t.TempDir(), StateFileName), Now: clock.Now,
		Pollers: map[Family]Poller{FamilyAnthropic: claude},
	})
	return service, clock, claude
}

func TestService_PollsOnlyStaleFamilies(t *testing.T) {
	service, clock, claude := newTestService(t, nil)
	ctx := context.Background()

	service.pollFamilies(ctx, service.stale) // never checked
	if claude.polls != 1 {
		t.Fatalf("polls = %d, want 1", claude.polls)
	}
	clock.now = clock.now.Add(staleAfter - time.Second)
	service.pollFamilies(ctx, service.stale)
	if claude.polls != 1 {
		t.Errorf("fresh family polled: polls = %d", claude.polls)
	}
	clock.now = clock.now.Add(time.Second)
	service.pollFamilies(ctx, service.stale)
	if claude.polls != 2 {
		t.Errorf("stale family not polled: polls = %d", claude.polls)
	}
}

func TestService_PassiveReadingDefersPoll(t *testing.T) {
	service, clock, claude := newTestService(t, nil)
	service.Record(okReading(clock.now, 10)) // the status line just reported

	clock.now = clock.now.Add(10 * time.Minute)
	service.pollFamilies(context.Background(), service.stale)
	if claude.polls != 0 {
		t.Errorf("polled although a passive reading is %v old", 10*time.Minute)
	}
}

func TestService_RecordAnnouncesAndSavesChanges(t *testing.T) {
	events := &recordedEvents{}
	service, clock, _ := newTestService(t, events)

	service.Record(okReading(clock.now, 10))
	service.Record(okReading(clock.now.Add(-time.Second), 99)) // older: dropped
	if events.count() != 1 {
		t.Fatalf("events = %d, want 1", events.count())
	}

	reloaded := NewService(Deps{StatePath: service.deps.StatePath})
	result, _ := reloaded.List(context.Background())
	if len(result.Snapshots) != 1 || result.Snapshots[0].Windows[0].UsedPercent != 10 {
		t.Errorf("reloaded = %+v", result.Snapshots)
	}
}

func TestService_RecordAnnouncesReadTimeWithoutSaving(t *testing.T) {
	events := &recordedEvents{}
	service, clock, _ := newTestService(t, events)
	service.Record(okReading(clock.now, 10))

	readAt := clock.now.Add(time.Minute)
	service.Record(okReading(readAt, 10)) // same content, newer read
	if events.count() != 2 {
		t.Fatalf("events = %d, want the read time announced", events.count())
	}
	if sent, _ := events.events[1].Payload.(Snapshot); sent.ObservedAt != FormatTime(readAt) {
		t.Errorf("announced observedAt = %q, want %q", sent.ObservedAt, FormatTime(readAt))
	}

	reloaded := NewService(Deps{StatePath: service.deps.StatePath})
	result, _ := reloaded.List(context.Background())
	if len(result.Snapshots) != 1 || result.Snapshots[0].ObservedAt != FormatTime(clock.now) {
		t.Errorf("saved = %+v, want the first read time kept on disk", result.Snapshots)
	}
}

func TestService_RefreshPollsEveryFamily(t *testing.T) {
	service, clock, claude := newTestService(t, nil)
	codex := &fakePoller{family: FamilyOpenAI, used: 5}
	service.deps.Pollers[FamilyOpenAI] = codex
	service.Record(okReading(clock.now, 10)) // fresh, but Refresh polls anyway

	result, err := service.Refresh(context.Background())
	if err != nil || claude.polls != 1 || codex.polls != 1 || len(result.Snapshots) != 2 {
		t.Errorf("Refresh = %+v, %v; polls claude=%d codex=%d", result, err, claude.polls, codex.polls)
	}
}

func TestService_StopDuringPollRecordsNothing(t *testing.T) {
	service, _, claude := newTestService(t, nil)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	service.pollFamilies(ctx, func(Family) bool { return true })
	result, _ := service.List(context.Background())
	if claude.polls != 0 || len(result.Snapshots) != 0 {
		t.Errorf("stopped service polled %d times, snapshots %+v", claude.polls, result.Snapshots)
	}
}

// fakeFeed returns its readings one per Next.
type fakeFeed struct{ readings []Reading }

func (f *fakeFeed) Next() (Reading, bool, error) {
	if len(f.readings) == 0 {
		return Reading{}, false, nil
	}
	reading := f.readings[0]
	f.readings = f.readings[1:]
	return reading, true, nil
}

func TestService_StartReadsFeeds(t *testing.T) {
	feed := &fakeFeed{readings: []Reading{okReading(time.Now(), 42)}}
	service := NewService(Deps{Feeds: []Feed{feed}})
	service.Start()
	service.Close()

	result, _ := service.List(context.Background())
	if len(result.Snapshots) != 1 || result.Snapshots[0].Windows[0].UsedPercent != 42 {
		t.Errorf("snapshots = %+v", result.Snapshots)
	}
}

func TestService_NotConfiguredRemovesSnapshot(t *testing.T) {
	events := &recordedEvents{}
	service, clock, _ := newTestService(t, events)
	balance := Reading{
		Family: FamilyDeepSeek, Source: SourceDeepSeekBalanceAPI, Status: StatusOK, At: clock.now,
		Balance: &Balance{Available: true, Currencies: []CurrencyBalance{{Currency: "CNY", Total: "5.00"}}},
	}
	service.Record(balance)
	service.Record(Reading{Family: FamilyDeepSeek, Status: StatusNotConfigured, At: clock.now})
	service.Record(Reading{Family: FamilyDeepSeek, Status: StatusNotConfigured, At: clock.now}) // already gone

	if events.count() != 2 {
		t.Fatalf("events = %d, want the balance and its removal", events.count())
	}
	removed, _ := events.events[1].Payload.(Snapshot)
	if removed.Family != FamilyDeepSeek || removed.Status != StatusNotConfigured || removed.Windows == nil {
		t.Errorf("removal = %+v", removed)
	}
	reloaded := NewService(Deps{StatePath: service.deps.StatePath})
	if result, _ := reloaded.List(context.Background()); len(result.Snapshots) != 0 {
		t.Errorf("saved snapshots = %+v, want none", result.Snapshots)
	}
}

func TestService_FirstPollCoversOnlyMissingFamilies(t *testing.T) {
	service, clock, claude := newTestService(t, nil)
	deepseek := &fakePoller{family: FamilyDeepSeek}
	service.deps.Pollers[FamilyDeepSeek] = deepseek
	service.Record(okReading(clock.now.Add(-time.Hour), 10)) // saved, but stale

	service.pollFamilies(context.Background(), service.missing)
	if claude.polls != 0 || deepseek.polls != 1 {
		t.Errorf("polls claude=%d deepseek=%d, want only the family without a snapshot", claude.polls, deepseek.polls)
	}
}

func TestService_PollsBalanceEveryCheck(t *testing.T) {
	service, clock, claude := newTestService(t, nil)
	deepseek := &fakePoller{family: FamilyDeepSeek}
	service.deps.Pollers[FamilyDeepSeek] = deepseek
	ctx := context.Background()

	service.pollFamilies(ctx, service.stale)
	clock.now = clock.now.Add(pollCheckInterval - 100*time.Millisecond) // a tick that comes a moment early
	service.pollFamilies(ctx, service.stale)
	if deepseek.polls != 2 || claude.polls != 1 {
		t.Errorf("polls deepseek=%d claude=%d, want deepseek at every check", deepseek.polls, claude.polls)
	}
}
