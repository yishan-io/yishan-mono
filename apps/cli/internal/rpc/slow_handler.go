package rpc

import (
	"time"

	"github.com/rs/zerolog/log"
)

// defaultSlowHandlerThreshold is how long a handler may run before the daemon
// log warns about it.
const defaultSlowHandlerThreshold = 5 * time.Second

func (s *Server) slowHandlerThreshold() time.Duration {
	if s.SlowHandlerThreshold > 0 {
		return s.SlowHandlerThreshold
	}
	return defaultSlowHandlerThreshold
}

// watchSlowHandler warns once a handler has run past the threshold, so a
// handler that never returns still shows up in the log, and warns again with
// the full duration when a slow handler returns. Call the returned function
// when the handler returns.
func (s *Server) watchSlowHandler(method string, remote bool) func() {
	threshold := s.slowHandlerThreshold()
	started := time.Now()
	timer := time.NewTimer(threshold)
	done := make(chan struct{})
	exited := make(chan struct{})
	go func() {
		defer close(exited)
		select {
		case <-timer.C:
			log.Warn().Str("method", method).Bool("remote", remote).
				Dur("threshold", threshold).Msg("rpc handler still running")
		case <-done:
		}
	}()
	return func() {
		timer.Stop()
		close(done)
		<-exited
		if elapsed := time.Since(started); elapsed >= threshold {
			log.Warn().Str("method", method).Bool("remote", remote).
				Dur("duration", elapsed).Msg("rpc handler slow")
		}
	}
}
