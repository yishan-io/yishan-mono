package sandbox

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// Register binds the sandbox methods. None of them changes the settings,
// which only the desktop's settings pages write. It works on a nil Service,
// which only lists the methods.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, MethodStatus, s.Status)
	rpc.Register(router, MethodListWrites, s.ListWrites)
	rpc.Register(router, MethodClearWrites, func(ctx context.Context, params ListWritesParams) (struct{}, error) {
		return struct{}{}, s.ClearWrites(ctx, params)
	})
	rpc.Register(router, MethodListDomains, s.ListDomains)
	rpc.Register(router, MethodClearDomains, func(ctx context.Context, params ClearDomainsParams) (struct{}, error) {
		return struct{}{}, s.ClearDomains(ctx, params)
	})
	rpc.Register(router, MethodDismissDomain, func(ctx context.Context, params DismissDomainParams) (struct{}, error) {
		return struct{}{}, s.DismissDomain(ctx, params)
	})
	rpc.Register(router, MethodDismissWrite, func(ctx context.Context, params DismissWriteParams) (struct{}, error) {
		return struct{}{}, s.DismissWrite(ctx, params)
	})
}
