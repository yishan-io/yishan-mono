// Package analytics is the Node application service for the overview.* RPC
// namespace: per-device usage analytics read from the daemon's local SQLite.
// It validates request scope and delegates aggregation to the store.
package analytics

import (
	"context"
	"time"

	"yishan/apps/cli/internal/rpc"
)

// Store is the read port for local Overview aggregates.
type Store interface {
	GetTokenUsageSeries(
		context.Context,
		OverviewFilter,
		OverviewGranularity,
	) (OverviewTokenUsageResult, error)
	GetModelBreakdown(context.Context, OverviewFilter) (OverviewModelBreakdownResult, error)
	GetWorkspaceInsights(context.Context, OverviewFilter) (OverviewWorkspaceInsightsResult, error)
	ListProjectsWithUsage(context.Context, OverviewFilter) (OverviewProjectsResult, error)
	GetMemoryUsage(context.Context, OverviewFilter, OverviewGranularity) (OverviewMemoryUsageResult, error)
}

// Deps are the explicit dependencies of the overview service. Now defaults to
// time.Now and exists for deterministic tests.
type Deps struct {
	Store Store
	Now   func() time.Time
}

// Service implements the overview.* RPC namespace.
type Service struct {
	deps Deps
}

// NewService builds the overview application service.
func NewService(deps Deps) *Service {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Service{deps: deps}
}

var rangeDays = map[string]int{"7d": 7, "30d": 30, "90d": 90}

// TokenUsage returns the usage series and totals for the requested scope.
func (s *Service) TokenUsage(
	ctx context.Context, request rpc.OverviewTokenUsageParams,
) (OverviewTokenUsageResult, error) {
	filter, err := s.filter(request.OverviewQueryParams)
	if err != nil {
		return OverviewTokenUsageResult{}, err
	}
	granularity, err := parseGranularity(request.Granularity)
	if err != nil {
		return OverviewTokenUsageResult{}, err
	}
	return s.deps.Store.GetTokenUsageSeries(ctx, filter, granularity)
}

// ModelBreakdown returns per-model usage for the requested scope.
func (s *Service) ModelBreakdown(
	ctx context.Context, request rpc.OverviewQueryParams,
) (OverviewModelBreakdownResult, error) {
	filter, err := s.filter(request)
	if err != nil {
		return OverviewModelBreakdownResult{}, err
	}
	return s.deps.Store.GetModelBreakdown(ctx, filter)
}

// WorkspaceInsights returns closed/primary workspace statistics.
func (s *Service) WorkspaceInsights(
	ctx context.Context, request rpc.OverviewQueryParams,
) (OverviewWorkspaceInsightsResult, error) {
	filter, err := s.filter(request)
	if err != nil {
		return OverviewWorkspaceInsightsResult{}, err
	}
	return s.deps.Store.GetWorkspaceInsights(ctx, filter)
}

// Projects returns the projects with usage in the requested
// range, for the project picker. The request's projectId is ignored.
func (s *Service) Projects(
	ctx context.Context, request rpc.OverviewQueryParams,
) (OverviewProjectsResult, error) {
	filter, err := s.filter(rpc.OverviewQueryParams{Range: request.Range})
	if err != nil {
		return OverviewProjectsResult{}, err
	}
	return s.deps.Store.ListProjectsWithUsage(ctx, filter)
}

// MemoryUsage returns the daily or weekly memory use for the requested scope.
func (s *Service) MemoryUsage(
	ctx context.Context, request rpc.OverviewMemoryUsageParams,
) (OverviewMemoryUsageResult, error) {
	filter, err := s.filter(request.OverviewQueryParams)
	if err != nil {
		return OverviewMemoryUsageResult{}, err
	}
	granularity, err := parseMemoryGranularity(request.Granularity)
	if err != nil {
		return OverviewMemoryUsageResult{}, err
	}
	return s.deps.Store.GetMemoryUsage(ctx, filter, granularity)
}

func (s *Service) filter(request rpc.OverviewQueryParams) (OverviewFilter, error) {
	days, ok := rangeDays[request.Range]
	if !ok {
		return OverviewFilter{}, rpc.NewError(rpc.CodeInvalidParams, "invalid range: "+request.Range)
	}
	now := s.deps.Now().UTC()
	return OverviewFilter{
		Since:     now.Add(-time.Duration(days) * 24 * time.Hour),
		Until:     now,
		ProjectID: request.ProjectID,
	}, nil
}

func parseMemoryGranularity(value string) (OverviewGranularity, error) {
	switch OverviewGranularity(value) {
	case "", OverviewGranularityWeek:
		return OverviewGranularityWeek, nil
	case OverviewGranularityDay:
		return OverviewGranularityDay, nil
	default:
		return "", rpc.NewError(rpc.CodeInvalidParams, "invalid granularity: "+value)
	}
}

func parseGranularity(value string) (OverviewGranularity, error) {
	switch OverviewGranularity(value) {
	case "", OverviewGranularityDay:
		return OverviewGranularityDay, nil
	case OverviewGranularityHour:
		return OverviewGranularityHour, nil
	default:
		return "", rpc.NewError(rpc.CodeInvalidParams, "invalid granularity: "+value)
	}
}
