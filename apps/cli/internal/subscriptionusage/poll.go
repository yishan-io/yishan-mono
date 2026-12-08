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
	// pollCheckInterval is how often the families' ages are checked.
	pollCheckInterval = time.Minute
	// feedCheckInterval is how often the feeds are read; it also coalesces
	// bursts, such as the writes of several busy Claude Code sessions.
	feedCheckInterval = 5 * time.Second
)

// Start runs the background checks until Close. The first poll waits a check
// interval, so it does not compete with the daemon's start.
func (s *Service) Start() {
	ctx, cancel := context.WithCancel(context.Background())
	s.cancel, s.done = cancel, make(chan struct{})
	go s.run(ctx)
}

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
	s.readFeeds()
	for {
		select {
		case <-ctx.Done():
			return
		case <-feedTicker.C:
			s.readFeeds()
		case <-pollTicker.C:
			s.pollFamilies(ctx, s.stale)
		}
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

// stale reports whether family's last check is older than staleAfter.
func (s *Service) stale(family Family) bool {
	s.mu.Lock()
	checked := ParseTime(s.snapshots[family].CheckedAt)
	s.mu.Unlock()
	return s.deps.Now().Sub(checked) >= staleAfter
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
