package preferences

import "yishan/apps/cli/internal/rpc"

// Register binds preference methods to their wire names.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, MethodPreferencesGet, s.Get)
	rpc.Register(router, MethodPreferencesSet, s.Set)
}
