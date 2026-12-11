package automation

import "yishan/apps/cli/internal/rpc"

// Register binds the automation methods to their typed implementations.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodAutomationList, s.List)
	rpc.Register(router, rpc.MethodAutomationGet, s.Get)
	rpc.Register(router, rpc.MethodAutomationCreate, s.Create)
	rpc.Register(router, rpc.MethodAutomationUpdate, s.Update)
	rpc.Register(router, rpc.MethodAutomationSetStatus, s.SetStatus)
	rpc.Register(router, rpc.MethodAutomationDelete, s.Delete)
	rpc.Register(router, rpc.MethodAutomationListRuns, s.ListRuns)
	rpc.Register(router, rpc.MethodAutomationRunNow, s.RunNow)
	rpc.Register(router, rpc.MethodAutomationRecentEvents, s.RecentEvents)
	rpc.Register(router, rpc.MethodAutomationTest, s.Test)
	rpc.Register(router, rpc.MethodAutomationTriggerTypes, s.TriggerTypes)
}
