package service

import (
	"sync"
	"time"

	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/tokenusage/pricing"
	"yishan/apps/cli/internal/tokenusage/scanner"
	"yishan/apps/cli/internal/tokenusage/store"
	"yishan/apps/cli/internal/workspace"

	agentkind "yishan/apps/cli/internal/agent/kind"
)

var tokenUsageScannableAgentKinds = agentkind.WithTokenTracking

// UsageUploader uploads hourly usage when an account is configured.
type UsageUploader interface {
	APIConfigured() bool
	UploadHourlyUsage(orgID string, rows []cloudapi.TokenUsageHourlyRowInput) error
}

// WorkspaceLister provides open workspaces for usage attribution.
type WorkspaceLister interface {
	List() []workspace.Workspace
}

// Collector owns the token-usage collection lifecycle. One background loop
// (see schedule.go) fires debounced per-agent scans and the periodic sync;
// Close stops it and waits for it and its in-flight scans. Scan, sync, backfill, and
// scheduling behavior live in their own files.
type Collector struct {
	mu             sync.Mutex
	registry       WorkspaceLister
	runtime        UsageUploader
	repo           store.HourlyUsageRepository
	pricingCatalog pricing.Catalog
	scanners       scanner.Scanners
	agents         map[string]*agentState
	debounce       time.Duration
	startupDelay   time.Duration
	closed         bool
	wake           chan struct{}
	done           chan struct{}
	loopDone       sync.WaitGroup
	scanWG         sync.WaitGroup // in-flight scans launched by the loop
}

// NewCollector builds the collector with an explicit pricing catalog (the
// tokenusage facade wires the disk-cached default catalog) and the scanner
// registry that maps agent kinds to their providers. It starts the
// scheduling loop, which Close stops.
func NewCollector(
	registry WorkspaceLister,
	runtime UsageUploader,
	repo store.HourlyUsageRepository,
	pricingCatalog pricing.Catalog,
	scanners scanner.Scanners,
) *Collector {
	if scanners == nil {
		scanners = scanner.DefaultScanners()
	}
	c := &Collector{
		registry:       registry,
		runtime:        runtime,
		repo:           repo,
		pricingCatalog: pricingCatalog,
		scanners:       scanners,
		agents:         make(map[string]*agentState),
		debounce:       tokenUsageHookDebounce,
		startupDelay:   tokenUsageStartupDelay,
		wake:           make(chan struct{}, 1),
		done:           make(chan struct{}),
	}
	c.loopDone.Add(1)
	go c.loop()
	return c
}

// StartStartupScan runs the historical cost backfill and schedules a startup
// scan for every scannable agent kind after a short delay. Periodic sync is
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
	for _, agentKind := range tokenUsageScannableAgentKinds {
		c.scheduleLocked(agentKind, dueAt, "startup")
	}
	c.wakeLoop()
}

// SyncNow runs a scan for every scannable agent kind immediately, bypassing
// the debounce window. Agents whose scan is already running are skipped; the
// trigger path (Trigger) coalesces those into a rerun.
func (c *Collector) SyncNow(source string) {
	for _, agentKind := range tokenUsageScannableAgentKinds {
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
// finish, and flushes pending rows. It is safe to call multiple times; later calls are no-ops.
func (c *Collector) Close() {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	c.closed = true
	c.mu.Unlock()

	close(c.done)
	c.loopDone.Wait()
	c.scanWG.Wait()
	c.syncPending("shutdown")
}
