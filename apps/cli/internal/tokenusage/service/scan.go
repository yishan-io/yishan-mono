package service

import (
	"context"
	"time"

	"github.com/rs/zerolog/log"
	"yishan/apps/cli/internal/tokenusage"
)

const tokenUsageScanOverlap = 2 * time.Hour

// runScan executes one scan for an agent kind: resolve the scan window, scan
// transcripts, enrich attribution, and replace the agent's hourly rows. A
// scan requested while another is running is rescheduled when the current
// scan finishes.
func (c *Collector) runScan(agentKind string, source string) {
	scanSinceUnixMilli, shouldRun := c.beginScan(agentKind)
	if !shouldRun {
		return
	}

	startedAt := time.Now()
	records, err := c.scanAgentSince(agentKind, scanSinceUnixMilli)
	if err == nil {
		records = tokenusage.EnrichFromWorkspaces(records, c.registry.List())
	}
	if err == nil {
		err = c.repo.ReplaceAgentHourlyRows(context.Background(), agentKind, records)
	}
	if err == nil {
		// Record the scan's start, not its end, so rows written while it ran
		// fall inside the next scan window.
		err = c.repo.SetLastAgentScanAt(context.Background(), agentKind, startedAt.UnixMilli())
	}
	if err != nil {
		log.Warn().Err(err).Str("agentKind", agentKind).Str("source", source).Msg("token usage scan failed")
	} else {
		log.Debug().
			Str("agentKind", agentKind).
			Str("source", source).
			Int("rows", len(records)).
			Dur("duration", time.Since(startedAt)).
			Msg("token usage scan completed")
	}

	c.finishScan(agentKind, err == nil)
}

func (c *Collector) scanAgentSince(agentKind string, scanSinceUnixMilli int64) ([]tokenusage.HourlyUsageRow, error) {
	scanInput := buildScanInput(
		c.registry,
		"daemon-"+agentKind,
		scanSinceUnixMilli,
		time.Now().UnixMilli(),
		"",
		c.pricingCatalog,
	)
	scan, ok := c.scanners[agentKind]
	if !ok {
		return []tokenusage.HourlyUsageRow{}, nil
	}
	return scan(context.Background(), scanInput)
}

// recentScanStartUnixMilli returns the agent's scan window start: its last
// successful scan start minus the overlap, or 0 (a full scan) when it has no
// recorded scan or the read fails.
func (c *Collector) recentScanStartUnixMilli(agentKind string) int64 {
	lastScanAt, err := c.repo.LastAgentScanAt(context.Background(), agentKind)
	if err != nil || lastScanAt == 0 {
		return 0
	}
	return time.UnixMilli(lastScanAt).UTC().Add(-tokenUsageScanOverlap).UnixMilli()
}

// beginScan marks an agent kind as running and resolves its scan window. It
// returns false when the collector is closed or the agent is already
// scanning, so the caller must not scan.
func (c *Collector) beginScan(agentKind string) (int64, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	st := c.stateLocked(agentKind)
	if c.closed || st.running {
		return 0, false
	}
	st.running = true
	st.due = time.Time{}
	return c.resolveScanStartUnixMilliLocked(agentKind), true
}

// finishScan clears the running marker. A trigger that arrived during the
// scan schedules exactly one follow-up scan after the debounce window.
func (c *Collector) finishScan(agentKind string, didSucceed bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	st := c.stateLocked(agentKind)
	st.running = false
	if didSucceed {
		st.recoverySince = 0
	}
	if st.rerun && !c.closed {
		st.due = time.Now().Add(c.debounce)
		st.dueSource = "rerun"
		c.wakeLoop()
	}
	st.rerun = false
}

func (c *Collector) resolveScanStartUnixMilli(agentKind string) int64 {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.resolveScanStartUnixMilliLocked(agentKind)
}

func (c *Collector) resolveScanStartUnixMilliLocked(agentKind string) int64 {
	scanSinceUnixMilli := c.recentScanStartUnixMilli(agentKind)
	recoverySinceUnixMilli := c.stateLocked(agentKind).recoverySince
	if recoverySinceUnixMilli == 0 {
		return scanSinceUnixMilli
	}
	if scanSinceUnixMilli == 0 || recoverySinceUnixMilli < scanSinceUnixMilli {
		return recoverySinceUnixMilli
	}
	return scanSinceUnixMilli
}
