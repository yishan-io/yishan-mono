package collection

import (
	"context"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/record"
	"yishan/apps/cli/internal/tokenusage/repository"
	"yishan/apps/cli/internal/tokenusage/scanner"
	"yishan/apps/cli/internal/workspace/instance"
)

// stubHourlyUsageRepository satisfies repository.HourlyUsageRepository with
// empty behavior; tests override individual methods via embedding.
type stubHourlyUsageRepository struct {
	state tokenusage.HourlyUsageSyncState
}

func (s *stubHourlyUsageRepository) ReplaceAgentHourlyRows(
	_ context.Context,
	_ string,
	_ []tokenusage.HourlyUsageRow,
) error {
	return nil
}

func (s *stubHourlyUsageRepository) ListDirtyHourlyRows(_ context.Context) ([]tokenusage.HourlyUsageRow, error) {
	return nil, nil
}

func (s *stubHourlyUsageRepository) MarkHourlyRowsSynced(
	_ context.Context,
	_ []tokenusage.HourlyUsageRow,
	_ int64,
) error {
	return nil
}

func (s *stubHourlyUsageRepository) GetHourlyUsageSyncState(
	_ context.Context,
) (tokenusage.HourlyUsageSyncState, error) {
	return s.state, nil
}

func (s *stubHourlyUsageRepository) PruneExpiredUnsyncedHourlyRows(context.Context) error {
	return nil
}

func (s *stubHourlyUsageRepository) EnsureCostBackfillStartedAt(_ context.Context, startedAt int64) (int64, error) {
	return startedAt, nil
}

func (s *stubHourlyUsageRepository) CostBackfillCompleted(context.Context) (bool, error) {
	return true, nil
}
func (s *stubHourlyUsageRepository) MarkCostBackfillCompleted(context.Context) error { return nil }
func (s *stubHourlyUsageRepository) BackfillEstimatedCost(
	context.Context, int64, tokenusage.HourlyUsageCostEstimator, tokenusage.CostBackfillOptions,
) (int, error) {
	return 0, nil
}

// countingHourlyUsageRepository records replace calls so tests can assert
// replacement (not append) semantics.
type countingHourlyUsageRepository struct {
	stubHourlyUsageRepository
	replaceCalls int
	lastRows     []tokenusage.HourlyUsageRow
}

func (s *countingHourlyUsageRepository) ReplaceAgentHourlyRows(
	ctx context.Context,
	agentKind string,
	rows []tokenusage.HourlyUsageRow,
) error {
	s.replaceCalls++
	s.lastRows = rows
	return nil
}

// failingReplaceRepository fails the row replacement once so tests can cover
// the scan-failure and rerun paths.
type failingReplaceRepository struct {
	stubHourlyUsageRepository
	failuresRemaining int
	replaceCalls      int
}

func (s *failingReplaceRepository) ReplaceAgentHourlyRows(
	ctx context.Context,
	agentKind string,
	rows []tokenusage.HourlyUsageRow,
) error {
	s.replaceCalls++
	if s.failuresRemaining > 0 {
		s.failuresRemaining--
		return errTestScanFailure
	}
	return nil
}

// dirtyRowRepository returns pre-set dirty rows and records mark-synced
// calls per org so tests can assert partial-sync semantics.
type dirtyRowRepository struct {
	stubHourlyUsageRepository
	dirtyRows   []tokenusage.HourlyUsageRow
	syncedOrgs  []string
	syncedCount int
	pruneCalls  int
}

func (s *dirtyRowRepository) ListDirtyHourlyRows(_ context.Context) ([]tokenusage.HourlyUsageRow, error) {
	return s.dirtyRows, nil
}

func (s *dirtyRowRepository) GetHourlyUsageSyncState(_ context.Context) (tokenusage.HourlyUsageSyncState, error) {
	return tokenusage.HourlyUsageSyncState{DirtyRows: len(s.dirtyRows), TotalRows: len(s.dirtyRows)}, nil
}

func (s *dirtyRowRepository) PruneExpiredUnsyncedHourlyRows(context.Context) error {
	s.pruneCalls++
	return nil
}

func (s *dirtyRowRepository) MarkHourlyRowsSynced(_ context.Context, rows []tokenusage.HourlyUsageRow, _ int64) error {
	if len(rows) == 0 {
		return nil
	}
	s.syncedOrgs = append(s.syncedOrgs, rows[0].OrganizationID)
	s.syncedCount += len(rows)
	return nil
}

// testAgentKind is a tracked kind whose scanner newTestCollector replaces
// with a deterministic empty one, so scheduling tests never read real
// session files.
const testAgentKind = agentkind.Pi

// newTestCollector builds a collector wired for scan-path tests: an empty
// registry, no runtime, the default scanner registry with testAgentKind
// stubbed to return no rows, and the given repository. Timers are initialized
// so trigger paths do not nil-map panic.
func newTestCollector(repo repository.HourlyUsageRepository) *Collector {
	scanners := scanner.DefaultRegistry()
	scanners.Register(
		testAgentKind,
		scanner.ScannerFunc(func(context.Context, scanner.ScanInput) ([]record.UsageRecord, error) {
			return []record.UsageRecord{}, nil
		}),
	)
	return &Collector{
		registry:             instance.NewRegistry(files.NewFileService()),
		repo:                 repo,
		scanners:             scanners,
		timers:               make(map[string]*time.Timer),
		inFlight:             make(map[string]bool),
		needsRerun:           make(map[string]bool),
		recoverySinceByAgent: make(map[string]int64),
		pending:              make(map[string][]tokenusage.HourlyUsageRow),
	}
}
