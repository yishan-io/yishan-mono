package service

import (
	"context"
	"sync"
	"testing"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/scanner"
	"yishan/apps/cli/internal/tokenusage/store"
	"yishan/apps/cli/internal/workspace/instance"
)

// stubHourlyUsageRepository satisfies store.HourlyUsageRepository with
// empty behavior; tests override individual methods via embedding. It keeps
// each agent's last scan start in memory.
type stubHourlyUsageRepository struct {
	mu       sync.Mutex
	lastScan map[string]int64
}

func (s *stubHourlyUsageRepository) ReplaceAgentHourlyRows(
	_ context.Context,
	_ string,
	_ []tokenusage.HourlyUsageRow,
) error {
	return nil
}

func (s *stubHourlyUsageRepository) LastAgentScanAt(_ context.Context, agentKind string) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.lastScan[agentKind], nil
}

func (s *stubHourlyUsageRepository) SetLastAgentScanAt(_ context.Context, agentKind string, startedAt int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.lastScan == nil {
		s.lastScan = map[string]int64{}
	}
	s.lastScan[agentKind] = startedAt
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

// testAgentKind is a tracked kind whose scanner newTestCollector replaces
// with a deterministic empty one, so scheduling tests never read real
// session files.
const testAgentKind = agentkind.Pi

// newTestCollector builds a collector wired for scan-path tests: an empty
// workspace registry, only testAgentKind registered (returning
// no rows, so tests never read real session files), and the given repository. The scheduling loop
// runs until the test ends.
func newTestCollector(t *testing.T, repo store.HourlyUsageRepository) *Collector {
	t.Helper()
	scanners := scanner.Scanners{
		testAgentKind: func(context.Context, scanner.ScanInput) ([]tokenusage.HourlyUsageRow, error) {
			return []tokenusage.HourlyUsageRow{}, nil
		},
	}
	c := NewCollector(instance.NewRegistry(files.NewFileService()), repo, nil, scanners)
	t.Cleanup(c.Close)
	return c
}
