package rpc

import (
	"context"
)

// The Services interfaces are the application-facing contract the rpc
// namespace handlers call. Each RPC method maps to exactly one typed service
// method. The daemon implements them; handlers never construct services.

// MemoryService backs the memory.* RPC methods. Each method is named after
// the wire method tail; the service type already carries the namespace.
type MemoryService interface {
	Search(ctx context.Context, req MemorySearchParams) (any, error)
	Reconcile(ctx context.Context) (any, error)
	Status(ctx context.Context) (any, error)
	Config(ctx context.Context) (any, error)
	SetConfig(ctx context.Context, req MemoryUpdateConfigParams) (any, error)
}
