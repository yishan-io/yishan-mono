package service

import (
	"slices"
	"strings"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
)

const (
	tokenUsageStartupDelay = 30 * time.Second
	tokenUsageHookDebounce = 45 * time.Second
	tokenUsageSyncInterval = 15 * time.Minute
)

// agentState is the scheduling state of one agent kind. All fields are
// guarded by Collector.mu.
type agentState struct {
	running       bool      // a scan is executing; no second scan may start
	rerun         bool      // a trigger arrived while running; scan once more
	due           time.Time // when the next scan fires; zero when none is scheduled
	dueSource     string    // log source for the scheduled scan
	recoverySince int64     // earliest requested scan window start, 0 when none
}

func (c *Collector) stateLocked(agentKind string) *agentState {
	st := c.agents[agentKind]
	if st == nil {
		st = &agentState{}
		c.agents[agentKind] = st
	}
	return st
}

// scheduleLocked sets the agent's next scan time, keeping an earlier one.
func (c *Collector) scheduleLocked(agentKind string, dueAt time.Time, source string) {
	st := c.stateLocked(agentKind)
	if st.due.IsZero() || dueAt.Before(st.due) {
		st.due = dueAt
		st.dueSource = source
	}
}

func (c *Collector) wakeLoop() {
	select {
	case c.wake <- struct{}{}:
	default:
	}
}

// Trigger schedules a scan for one agent kind after the hook debounce window;
// a burst of triggers restarts the window and causes one scan. If a scan for
// that kind is already running, the trigger is coalesced into a single rerun.
func (c *Collector) Trigger(agentKind string, source string) {
	normalizedAgentKind := normalizeTokenUsageAgentKind(agentKind)
	if normalizedAgentKind == "" {
		return
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	st := c.stateLocked(normalizedAgentKind)
	if st.running {
		st.rerun = true
		return
	}
	st.due = time.Now().Add(c.debounce)
	st.dueSource = source
	c.wakeLoop()
}

func normalizeTokenUsageAgentKind(agentKind string) string {
	normalized := strings.ToLower(strings.TrimSpace(agentKind))
	if slices.Contains(agentkind.WithTokenTracking, normalized) {
		return normalized
	}
	return ""
}

// loop is the collector's only background goroutine. It launches due per-agent
// scans and runs the periodic sync, and exits when done is closed.
func (c *Collector) loop() {
	defer c.loopDone.Done()
	ticker := time.NewTicker(tokenUsageSyncInterval)
	defer ticker.Stop()
	for {
		var dueTimer *time.Timer
		var dueC <-chan time.Time
		if wait, ok := c.untilNextDue(); ok {
			dueTimer = time.NewTimer(wait)
			dueC = dueTimer.C
		}
		select {
		case <-c.done:
			if dueTimer != nil {
				dueTimer.Stop()
			}
			return
		case <-c.wake:
		case <-dueC:
			c.runDueScans()
		case <-ticker.C:
			c.periodicSync()
		}
		if dueTimer != nil {
			dueTimer.Stop()
		}
	}
}

func (c *Collector) untilNextDue() (time.Duration, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	var next time.Time
	for _, st := range c.agents {
		if !st.due.IsZero() && (next.IsZero() || st.due.Before(next)) {
			next = st.due
		}
	}
	if next.IsZero() {
		return 0, false
	}
	return time.Until(next), true
}

type dueScan struct{ agentKind, source string }

func (c *Collector) takeDueScans() []dueScan {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := time.Now()
	var due []dueScan
	for agentKind, st := range c.agents {
		if !st.due.IsZero() && !st.due.After(now) {
			due = append(due, dueScan{agentKind, st.dueSource})
			st.due = time.Time{}
		}
	}
	return due
}

// runDueScans launches each due scan in its own goroutine so scans for
// different agent kinds run concurrently and never block the loop. Each
// goroutine ends when its scan returns; Close waits for them. A finished scan
// that schedules a rerun wakes the loop (see finishScan).
func (c *Collector) runDueScans() {
	for _, scan := range c.takeDueScans() {
		select {
		case <-c.done:
			return
		default:
		}
		c.scanWG.Add(1)
		go func() {
			defer c.scanWG.Done()
			c.runScan(scan.agentKind, scan.source)
		}()
	}
}

func (c *Collector) periodicSync() {
	c.refreshPricingAndBackfill()
	c.maybeBackfillHistoricalCost("periodic", false)
	c.syncPending("periodic")
}

func (c *Collector) refreshPricingAndBackfill() {
	if c.pricingCatalog != nil {
		c.pricingCatalog.RefreshIfStaleAsync(func() {
			c.maybeBackfillHistoricalCost("pricing-refresh", true)
		})
	}
}
