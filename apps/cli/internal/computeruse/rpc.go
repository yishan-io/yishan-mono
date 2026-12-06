package computeruse

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// Register binds the computerUse methods. It works on a nil Service, which
// only lists them.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, MethodStatus, s.Status)
	rpc.RegisterNoParams(router, MethodUninstall, s.Uninstall)
	rpc.Register(router, MethodSetEnabled, s.SetEnabled)
	rpc.RegisterNoParams(router, MethodOpenPermissions, func(ctx context.Context) (struct{}, error) {
		return struct{}{}, s.OpenPermissions(ctx)
	})
}
