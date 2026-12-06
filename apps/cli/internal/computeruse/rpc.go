package computeruse

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// Register binds the computerUse methods. It works on a nil Service, which
// only lists them.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, MethodStatus, s.Status)
	rpc.RegisterNoParams(router, MethodInstall, s.Install)
	rpc.RegisterNoParams(router, MethodUninstall, s.Uninstall)
	rpc.RegisterNoParams(router, MethodOpenPermissions, func(ctx context.Context) (struct{}, error) {
		return struct{}{}, s.OpenPermissions(ctx)
	})
}
