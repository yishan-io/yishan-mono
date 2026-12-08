package rpc

import (
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"sort"
	"strings"
)

// The method table is the single source of truth for typed RPC methods. Each
// Register call binds a wire method name to a Go function, and records the
// params and result types so a generator can reflect over Router.Methods.

// MethodInfo describes one registered method. Params is nil when the method
// takes no params. Result is nil when the method returns no value.
type MethodInfo struct {
	Name   string
	Params reflect.Type
	Result reflect.Type
	// Remote reports whether clients that reach the daemon through the relay
	// may call the method (see AllowRemote).
	Remote bool
}

// MethodOption adjusts a method at registration.
type MethodOption func(*MethodInfo)

// AllowRemote lets clients that reach the daemon through the relay call the
// method. Without it a remote call is forbidden, so a new method stays local
// until it is marked here on purpose.
func AllowRemote(info *MethodInfo) {
	info.Remote = true
}

type methodEntry struct {
	info MethodInfo
	call func(ctx context.Context, connection *Connection, params json.RawMessage) (any, error)
}

// Register binds name to fn. The params are decoded into Req (a missing or
// malformed params value is an invalid-params error) and the Res value is
// encoded by the transport.
func Register[Req, Res any](
	router *Router, name string, fn func(ctx context.Context, req Req) (Res, error), opts ...MethodOption,
) {
	router.addMethod(opts, methodEntry{
		info: MethodInfo{Name: name, Params: reflect.TypeFor[Req](), Result: resultType[Res]()},
		call: func(ctx context.Context, _ *Connection, params json.RawMessage) (any, error) {
			var req Req
			if err := DecodeParams(params, &req); err != nil {
				return nil, err
			}
			return fn(ctx, req)
		},
	})
}

// RegisterNoParams binds a method that takes no params; any params the client
// sends are ignored.
func RegisterNoParams[Res any](
	router *Router, name string, fn func(ctx context.Context) (Res, error), opts ...MethodOption,
) {
	router.addMethod(opts, methodEntry{
		info: MethodInfo{Name: name, Result: resultType[Res]()},
		call: func(ctx context.Context, _ *Connection, _ json.RawMessage) (any, error) {
			return fn(ctx)
		},
	})
}

// RegisterConnNoParams binds a connection-aware method that ignores params.
func RegisterConnNoParams[Res any](
	router *Router, name string, fn func(context.Context, *Connection) (Res, error), opts ...MethodOption,
) {
	router.addMethod(opts, methodEntry{
		info: MethodInfo{Name: name, Result: resultType[Res]()},
		call: func(ctx context.Context, connection *Connection, _ json.RawMessage) (any, error) {
			return fn(ctx, connection)
		},
	})
}

// RegisterOptionalParams binds a method whose params may be absent: missing
// params decode to the zero Req. Present params must still be valid.
func RegisterOptionalParams[Req, Res any](
	router *Router,
	name string,
	fn func(ctx context.Context, req Req) (Res, error),
	opts ...MethodOption,
) {
	router.addMethod(opts, methodEntry{
		info: MethodInfo{Name: name, Params: reflect.TypeFor[Req](), Result: resultType[Res]()},
		call: func(ctx context.Context, _ *Connection, params json.RawMessage) (any, error) {
			var req Req
			if len(params) > 0 {
				if err := DecodeParams(params, &req); err != nil {
					return nil, err
				}
			}
			return fn(ctx, req)
		},
	})
}

// WithoutContext adapts a function that takes no context to a table method.
func WithoutContext[Req, Res any](fn func(Req) (Res, error)) func(context.Context, Req) (Res, error) {
	return func(_ context.Context, req Req) (Res, error) {
		return fn(req)
	}
}

// RegisterConn binds a method that also needs the calling connection (for
// example to attach a subscription to it).
func RegisterConn[Req, Res any](
	router *Router,
	name string,
	fn func(ctx context.Context, connection *Connection, req Req) (Res, error),
	opts ...MethodOption,
) {
	router.addMethod(opts, methodEntry{
		info: MethodInfo{Name: name, Params: reflect.TypeFor[Req](), Result: resultType[Res]()},
		call: func(ctx context.Context, connection *Connection, params json.RawMessage) (any, error) {
			var req Req
			if err := DecodeParams(params, &req); err != nil {
				return nil, err
			}
			return fn(ctx, connection, req)
		},
	})
}

// resultType is nil for struct{}, the result type of a method with no value.
func resultType[Res any]() reflect.Type {
	if t := reflect.TypeFor[Res](); t != reflect.TypeFor[struct{}]() {
		return t
	}
	return nil
}

func (r *Router) addMethod(opts []MethodOption, entry methodEntry) {
	for _, opt := range opts {
		opt(&entry.info)
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.methods[entry.info.Name]; exists {
		panic(fmt.Sprintf("rpc: method %q registered twice", entry.info.Name))
	}
	r.methods[entry.info.Name] = entry
	if namespace, _, found := strings.Cut(entry.info.Name, "."); found {
		r.tableNamespaces[namespace] = true
	}
}

// Methods lists the typed methods in name order.
func (r *Router) Methods() []MethodInfo {
	r.mu.RLock()
	defer r.mu.RUnlock()
	infos := make([]MethodInfo, 0, len(r.methods))
	for _, entry := range r.methods {
		infos = append(infos, entry.info)
	}
	sort.Slice(infos, func(i, j int) bool { return infos[i].Name < infos[j].Name })
	return infos
}
