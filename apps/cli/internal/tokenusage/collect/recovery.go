package collect

import (
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
)

const recoveryBackfillWindow = 30 * 24 * time.Hour

// RequestRecentRecoveryScan asks for a scan of every scannable agent kind that
// covers the trailing recovery window. It returns immediately; the scheduling
// loop runs the scans. An agent already scanning gets one follow-up scan, and
// the earliest requested window wins until a scan succeeds.
func (c *Collector) RequestRecentRecoveryScan(source string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	since := time.Now().UTC().Add(-recoveryBackfillWindow).UnixMilli()
	now := time.Now()
	for _, agentKind := range agentkind.WithTokenTracking {
		st := c.stateLocked(agentKind)
		if st.recoverySince == 0 || since < st.recoverySince {
			st.recoverySince = since
		}
		if st.running {
			st.rerun = true
			continue
		}
		st.due = now
		st.dueSource = source
	}
	c.wakeLoop()
}
