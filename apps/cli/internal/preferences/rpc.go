package preferences

import "yishan/apps/cli/internal/rpc"

// Register binds preference methods to their wire names. The phone may read
// preferences through the relay (it opens Claude Code as the desktop's
// setting says); they hold choices, not secrets. Only this computer writes them.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, MethodPreferencesGet, s.Get, rpc.AllowRemote)
	rpc.Register(router, MethodPreferencesSet, s.Set)
}
