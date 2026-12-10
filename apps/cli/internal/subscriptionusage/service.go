package subscriptionusage

import (
	"context"
	"sync"
	"sync/atomic"
	"time"

	"github.com/rs/zerolog/log"

	eventbus "yishan/apps/cli/internal/events"
)

// Publisher sends frontend events.
type Publisher interface {
	Publish(event eventbus.Event)
}

// Poller checks one family's usage actively. A failed check is a reading too:
// its Status and Message say why.
type Poller interface {
	Poll(ctx context.Context, now time.Time) Reading
}

// Feed is a passive source read on a short cadence, such as the file Claude
// Code's status line leaves. ok is false when it has nothing new.
type Feed interface {
	Next() (reading Reading, ok bool, err error)
}

// Deps configures the Service.
type Deps struct {
	Events Publisher
	// StatePath keeps the snapshots across restarts; empty keeps them in
	// memory only.
	StatePath string
	// Pollers check each family when its last check is stale; a family
	// without one is only read passively.
	Pollers map[Family]Poller
	// Feeds are read every feedCheckInterval.
	Feeds []Feed
	// Now is the clock; nil is time.Now.
	Now func() time.Time
}

// Service keeps each family's newest snapshot. Passive readings arrive as
// they happen; a family whose last check is older than staleAfter is polled.
type Service struct {
	deps Deps

	mu        sync.Mutex
	snapshots map[Family]Snapshot
	// polls serialises the background poll and Refresh.
	polls sync.Mutex
	// saves serialises writes of the state file.
	saves sync.Mutex

	// enabled is whether the background polls and feed reads run; the
	// user turns it off with the usage monitor in Settings.
	enabled atomic.Bool
	// resumed wakes the background checks when they are turned back on.
	resumed chan struct{}

	cancel context.CancelFunc
	done   chan struct{}
}

// NewService builds the service and loads the saved snapshots.
func NewService(deps Deps) *Service {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	s := &Service{deps: deps, snapshots: make(map[Family]Snapshot), resumed: make(chan struct{}, 1)}
	s.enabled.Store(true)
	if deps.StatePath != "" {
		saved, err := loadState(deps.StatePath)
		if err != nil {
			log.Warn().Err(err).Msg("subscription usage: starting without the saved snapshots")
		}
		s.snapshots = saved
	}
	return s
}

// List returns every family's snapshot that has one.
func (s *Service) List(context.Context) (ListResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	result := ListResult{Snapshots: []Snapshot{}}
	for _, family := range families {
		if snapshot, ok := s.snapshots[family]; ok {
			result.Snapshots = append(result.Snapshots, snapshot)
		}
	}
	return result, nil
}

// Refresh polls every family now, whatever the age of its snapshot, and
// returns the snapshots.
func (s *Service) Refresh(ctx context.Context) (ListResult, error) {
	s.pollFamilies(ctx, func(Family) bool { return true })
	return s.List(ctx)
}

// Record folds a reading into its family's snapshot, then saves and
// announces the snapshot when its content changed. A reading with the same
// content but a newer read time is announced, so the frontend shows when the
// usage was last read, but not saved: DeepSeek is polled every minute and
// Codex reports on every agent reply, and a stale saved time only costs an
// earlier poll after a restart. A not-configured reading removes the
// snapshot; the removal is announced as an empty snapshot.
func (s *Service) Record(reading Reading) {
	if reading.Status == StatusNotConfigured {
		s.remove(reading.Family)
		return
	}
	s.mu.Lock()
	next, what := apply(s.snapshots[reading.Family], reading)
	s.snapshots[reading.Family] = next
	s.mu.Unlock()
	switch what {
	case changeContent:
		s.save()
		s.publish(next)
	case changeReadTime:
		s.publish(next)
	case changeNone:
	}
}

// remove drops family's snapshot, so the family is hidden, and announces it.
func (s *Service) remove(family Family) {
	s.mu.Lock()
	_, ok := s.snapshots[family]
	delete(s.snapshots, family)
	s.mu.Unlock()
	if ok {
		s.save()
		s.publish(Snapshot{Family: family, Windows: []Window{}, Status: StatusNotConfigured})
	}
}

// publish sends the changed snapshot to the frontend.
func (s *Service) publish(next Snapshot) {
	if s.deps.Events != nil {
		s.deps.Events.Publish(eventbus.Event{Topic: eventbus.TopicSubscriptionUsageChanged, Payload: next})
	}
}

// save writes the snapshots; a failure only costs a poll after a restart.
func (s *Service) save() {
	if s.deps.StatePath == "" {
		return
	}
	s.saves.Lock()
	defer s.saves.Unlock()
	snapshots, _ := s.List(context.Background()) // List cannot fail
	if err := saveState(s.deps.StatePath, snapshots.Snapshots); err != nil {
		log.Warn().Err(err).Msg("subscription usage: could not save the snapshots")
	}
}
