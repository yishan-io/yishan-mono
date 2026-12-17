package analytics

import "yishan/apps/cli/internal/rpc"

// Register binds the Overview methods to their typed implementations.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodOverviewTokenUsage, s.TokenUsage)
	rpc.Register(router, rpc.MethodOverviewModelBreakdown, s.ModelBreakdown)
	rpc.Register(router, rpc.MethodOverviewWorkspaceInsights, s.WorkspaceInsights)
	rpc.Register(router, rpc.MethodOverviewProjects, s.Projects)
	rpc.Register(router, rpc.MethodOverviewMemoryUsage, s.MemoryUsage)
}
