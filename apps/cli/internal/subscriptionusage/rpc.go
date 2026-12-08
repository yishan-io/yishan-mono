package subscriptionusage

import "yishan/apps/cli/internal/rpc"

// Register binds the subscriptionUsage methods. It works on a nil Service,
// which only lists them.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, MethodList, s.List)
	rpc.RegisterNoParams(router, MethodRefresh, s.Refresh)
}
