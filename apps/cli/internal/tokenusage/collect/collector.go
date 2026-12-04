package collect

import (
	"context"
	"sync"
	"time"

	"yishan/apps/cli/internal/tokenusage/pricing"
	"yishan/apps/cli/internal/tokenusage/scanner"
	"yishan/apps/cli/internal/workspace"

	agentkind "yishan/apps/cli/internal/agent/kind"
)

// WorkspaceLister provides open workspaces for usage attribution.
type WorkspaceLister interface {
	List() []workspace.Workspace
}

// Collector owns the token-usage collection lifecycle. One background loop
// (see schedule.go) fires debounced per-agent scans and the periodic tick;
// Close stops it and waits for it and its in-flight scans. Scan, backfill, and
// scheduling behavior live in their own files.
type Collector struct {
	mu             sync.Mutex
	registry       WorkspaceLister
	repo           Store
	pricingCatalog pricing.Catalog
	scanners       scanner.Scanners
	agents         map[string]*agentState
	debounce       time.Duration
	startupDelay   time.Duration
	closed         bool
	wake           chan struct{}
	done           chan struct{}
	loopDone       sync.WaitGroup
	scanWG         sync.WaitGroup // in-flight scans and pricing refreshes
	// ctx ends with Close, cancelling a pricing refresh in flight.
	ctx    context.Context
	cancel context.CancelFunc
}

// NewCollector builds the collector with an explicit pricing catalog (the
// tokenusage facade wires the disk-cached default catalog) and the scanner
// registry that maps agent kinds to their providers. It starts the
// scheduling loop, which Close stops.
func NewCollector(
	registry WorkspaceLister,
	repo Store,
	pricingCatalog pricing.Catalog,
	scanners scanner.Scanners,
) *Collector {
	if scanners == nil {
		scanners = scanner.Default()
	}
	c := &Collector{
		registry:       registry,
		repo:           repo,
		pricingCatalog: pricingCatalog,
		scanners:       scanners,
		agents:         make(map[string]*agentState),
		debounce:       hookDebounce,
		startupDelay:   startupDelay,
		wake:           make(chan struct{}, 1),
		done:           make(chan struct{}),
	}
	c.ctx, c.cancel = context.WithCancel(context.Background())
	c.loopDone.Add(1)
	go c.loop()
	return c
}

// StartStartupScan runs the historical cost backfill and schedules a startup
// scan for every scannable agent kind after a short delay. The periodic tick is
// owned by the scheduling loop.
func (c *Collector) StartStartupScan() {
	c.ensureHistoricalCostBackfillStarted()
	c.refreshPricingAndBackfill()
	c.maybeBackfillHistoricalCost("startup", false)

	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	dueAt := time.Now().Add(c.startupDelay)
	for _, agentKind := range agentkind.WithTokenTracking {
		c.scheduleLocked(agentKind, dueAt, "startup")
	}
	c.wakeLoop()
}

// ScanNow runs a scan for every scannable agent kind immediately, bypassing
// the debounce window. Agents whose scan is already running are skipped; the
// trigger path (Trigger) coalesces those into a rerun.
func (c *Collector) ScanNow(source string) {
	for _, agentKind := range agentkind.WithTokenTracking {
		c.mu.Lock()
		if c.closed {
			c.mu.Unlock()
			return
		}
		st := c.stateLocked(agentKind)
		skip := st.running
		if !skip {
			st.due = time.Time{}
		}
		c.mu.Unlock()
		if !skip {
			c.runScan(agentKind, source)
		}
	}
}

// Close stops the scheduling loop, waits for it and its in-flight scans to
// finish. It is safe to call multiple times; later calls are no-ops.
func (c *Collector) Close() {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	c.closed = true
	c.mu.Unlock()

	close(c.done)
	c.cancel()
	c.loopDone.Wait()
	c.scanWG.Wait()
}
