package automation

import "yishan/apps/cli/internal/rpc"

// Register binds the automation methods to their typed implementations.
// The phone may see automations, pause or resume one and run one as it is
// stored; what an automation does is only changed on this computer.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodAutomationList, s.List, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodAutomationGet, s.Get, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodAutomationCreate, s.Create)
	rpc.Register(router, rpc.MethodAutomationUpdate, s.Update)
	rpc.Register(router, rpc.MethodAutomationSetStatus, s.SetStatus, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodAutomationDelete, s.Delete)
	rpc.Register(router, rpc.MethodAutomationListRuns, s.ListRuns, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodAutomationRunNow, s.RunNow, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodAutomationRecentEvents, s.RecentEvents)
	rpc.Register(router, rpc.MethodAutomationTest, s.Test)
	rpc.Register(router, rpc.MethodAutomationTriggerTypes, s.TriggerTypes)
}
