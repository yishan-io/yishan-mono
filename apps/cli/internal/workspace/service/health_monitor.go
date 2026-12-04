package service

import (
	"context"
	"time"
)

const healthCheckInterval = 15 * time.Second

// StartBackground starts cleanup retry and workspace health checks.
// The daemon calls it once after restoring workspaces.
func (s *Service) StartBackground() {
	s.startCleanupRetry(s.background)
	s.startHealthMonitor(s.background)
}

// StopBackground cancels the background loops and cleanups without waiting for them.
func (s *Service) StopBackground() {
	s.cancelBackground()
}

func (s *Service) startHealthMonitor(ctx context.Context) {
	go func() {
		ticker := time.NewTicker(healthCheckInterval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				s.CheckHealth(ctx)
			}
		}
	}()
}
