package host

import (
	"context"

	"github.com/rs/zerolog/log"
)

// StopResult describes how a session ended.
type StopResult struct {
	// Forced is true when the running turn did not settle within the grace
	// period and the session was closed without it.
	Forced bool
}

// Stop ends the session and releases everything it owns. It never blocks
// longer than the host's stop grace plus the close itself:
//
//  1. cancel the run context and abort, waiting up to the grace period;
//  2. if the turn is still running (a tool ignoring cancellation), detach it:
//     the session closes anyway and whatever that turn produces later is
//     dropped.
//
// Stop is idempotent; later calls return the first result.
func (s *Session) Stop() StopResult {
	s.stopOnce.Do(s.stop)
	return s.stopResult
}

func (s *Session) stop() {
	s.stopping.Store(true)
	s.cancelRun()
	settled := s.waitSettled()
	if !settled {
		s.detached.Store(true)
		log.Warn().Str("sessionId", s.id).Dur("grace", s.host.opts.StopGrace).
			Msg("ys session: turn ignored cancellation; closing without it")
	}
	s.closeResources()
	s.host.release(s.id, s)
	s.stopResult = StopResult{Forced: !settled}
}

func (s *Session) waitSettled() bool {
	ctx, cancel := context.WithTimeout(context.Background(), s.host.opts.StopGrace)
	defer cancel()
	return guard("abort", func() error { return s.inner.Abort(ctx) }) == nil
}
