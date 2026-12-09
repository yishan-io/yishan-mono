package project

import "yishan/apps/cli/internal/rpc"

// Register registers the project.* methods. Every method has real logic
// (storage guard, ownership check, input trimming, error mapping), so each
// stays a Service method.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodProjectList, s.List, rpc.AllowRemote)
	rpc.RegisterNoParams(router, rpc.MethodProjectListWithWkspaces, s.ListWithWorkspaces, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodProjectCreate, s.Create)
	rpc.Register(router, rpc.MethodProjectUpdate, s.Update)
	rpc.Register(router, rpc.MethodProjectDelete, s.Delete)
	rpc.Register(router, rpc.MethodProjectPromoteGit, s.PromoteGit)
	rpc.Register(router, rpc.MethodProjectUpgradeToGit, s.UpgradeToGit)
	rpc.Register(router, rpc.MethodProjectEnsureTaskPrefix, s.EnsureTaskPrefix)
	rpc.Register(router, rpc.MethodProjectReorder, s.Reorder)
	rpc.Register(router, rpc.MethodProjectReorderWkspaces, s.ReorderWorkspaces)
}
