package service

import (
	"context"
	"time"
)

const healthCheckInterval = 15 * time.Second

// StartBackground starts cleanup retry and workspace health checks.
// The daemon calls it once after restoring workspaces.
func (s *Service) StartBackground() {
	ctx, cancel := context.WithCancel(context.Background())
	s.cancelBackground = cancel
	s.startCleanupRetry(ctx)
	s.startHealthMonitor(ctx)
}

// StopBackground cancels the background loops without waiting for in-flight checks.
func (s *Service) StopBackground() {
	if s.cancelBackground != nil {
		s.cancelBackground()
	}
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
