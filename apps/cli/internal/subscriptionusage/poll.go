package subscriptionusage

import (
	"context"
	"time"

	"github.com/rs/zerolog/log"
)

const (
	// staleAfter is how old a family's last check may get before it is
	// polled. A passive reading counts as a check, so a family that Claude
	// Code's status line or the Yishan agent keeps fresh is never polled.
	staleAfter = 15 * time.Minute
	// balanceStaleAfter is staleAfter for a pay-as-you-go balance: reading it
	// costs no tokens, its API limits only concurrent model requests, and no
	// passive reading keeps it fresh, so it is read at every poll check. It
	// is just under pollCheckInterval, so a tick that comes a moment early
	// still polls it.
	balanceStaleAfter = pollCheckInterval - 5*time.Second
	// pollCheckInterval is how often the families' ages are checked.
	pollCheckInterval = time.Minute
	// feedCheckInterval is how often the feeds are read; it also coalesces
	// bursts, such as the writes of several busy Claude Code sessions.
	feedCheckInterval = 5 * time.Second
	// firstPollDelay is when a family without a snapshot, such as one whose
	// key was just added, is first polled: soon, not a poll check later.
	firstPollDelay = 5 * time.Second
)

// Start runs the background checks until Close. Families without a snapshot
// are polled shortly after the start; the others wait a check interval, so
// their polls do not compete with the daemon's start.
func (s *Service) Start() {
	ctx, cancel := context.WithCancel(context.Background())
	s.cancel, s.done = cancel, make(chan struct{})
	go s.run(ctx)
}

// SetEnabled turns the background polls and feed reads on or off. Passive
// readings that Record gets from elsewhere are kept either way. Turning them
// back on reads the feeds and polls the families that are due at once, so the
// usage shown is fresh.
func (s *Service) SetEnabled(enabled bool) {
	if s.enabled.Swap(enabled) == enabled || !enabled {
		return
	}
	select {
	case s.resumed <- struct{}{}:
	default:
	}
}

// Enabled says usage is tracked; a source that has to ask for a reading
// checks it first.
func (s *Service) Enabled() bool { return s.enabled.Load() }

// Close stops the background checks and waits for the one running.
func (s *Service) Close() {
	if s.cancel == nil {
		return
	}
	s.cancel()
	<-s.done
}

func (s *Service) run(ctx context.Context) {
	defer close(s.done)
	pollTicker := time.NewTicker(pollCheckInterval)
	defer pollTicker.Stop()
	feedTicker := time.NewTicker(feedCheckInterval)
	defer feedTicker.Stop()
	firstPoll := time.NewTimer(firstPollDelay)
	defer firstPoll.Stop()
	s.readFeedsIfEnabled()
	for {
		select {
		case <-ctx.Done():
			return
		case <-feedTicker.C:
			s.readFeedsIfEnabled()
		case <-firstPoll.C:
			s.pollFamiliesIfEnabled(ctx, s.missing)
		case <-pollTicker.C:
			s.pollFamiliesIfEnabled(ctx, s.stale)
		case <-s.resumed:
			s.readFeedsIfEnabled()
			s.pollFamiliesIfEnabled(ctx, s.due)
		}
	}
}

func (s *Service) readFeedsIfEnabled() {
	if s.enabled.Load() {
		s.readFeeds()
	}
}

func (s *Service) pollFamiliesIfEnabled(ctx context.Context, due func(Family) bool) {
	if s.enabled.Load() {
		s.pollFamilies(ctx, due)
	}
}

// readFeeds records each feed's new reading.
func (s *Service) readFeeds() {
	for _, feed := range s.deps.Feeds {
		reading, ok, err := feed.Next()
		if err != nil {
			log.Debug().Err(err).Msg("subscription usage: feed unreadable")
			continue
		}
		if ok {
			s.Record(reading)
		}
	}
}

// missing reports whether family has no snapshot yet.
func (s *Service) missing(family Family) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, ok := s.snapshots[family]
	return !ok
}

// due reports whether family has no snapshot yet or a stale one.
func (s *Service) due(family Family) bool { return s.missing(family) || s.stale(family) }

// stale reports whether family's last check is older than staleAfter.
func (s *Service) stale(family Family) bool {
	s.mu.Lock()
	checked := ParseTime(s.snapshots[family].CheckedAt)
	s.mu.Unlock()
	return s.deps.Now().Sub(checked) >= staleAfterOf(family)
}

// staleAfterOf is how old family's last check may get before it is polled.
func staleAfterOf(family Family) time.Duration {
	if family == FamilyDeepSeek {
		return balanceStaleAfter
	}
	return staleAfter
}

// pollFamilies polls each family due says needs it, one at a time.
func (s *Service) pollFamilies(ctx context.Context, due func(Family) bool) {
	s.polls.Lock()
	defer s.polls.Unlock()
	for _, family := range families {
		poller, ok := s.deps.Pollers[family]
		if !ok || !due(family) {
			continue
		}
		if ctx.Err() != nil {
			return
		}
		reading := poller.Poll(ctx, s.deps.Now())
		if ctx.Err() != nil { // stopped mid-poll: not the source's failure
			return
		}
		s.Record(reading)
	}
}
