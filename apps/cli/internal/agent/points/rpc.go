package points

import "yishan/apps/cli/internal/rpc"

// Register binds the points methods, for this computer only. It works on a
// nil Service, which only lists them.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, MethodList, s.List)
	rpc.Register(router, MethodRefresh, s.Refresh)
	rpc.Register(router, MethodDismiss, s.Dismiss)
	rpc.Register(router, MethodRestore, s.Restore)
	rpc.RegisterNoParams(router, MethodGetConfig, s.GetConfig)
	rpc.Register(router, MethodUpdateConfig, s.UpdateConfig)
}
