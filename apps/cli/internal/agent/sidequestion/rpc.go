package sidequestion

import "yishan/apps/cli/internal/rpc"

// Register binds the sideQuestion methods, for this computer only. It works on
// a nil Service, which only lists them.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, MethodList, s.List)
	rpc.Register(router, MethodAsk, s.Ask)
	rpc.Register(router, MethodRetry, s.Retry)
	rpc.Register(router, MethodCancel, s.Cancel)
	rpc.Register(router, MethodDelete, s.Delete)
}
