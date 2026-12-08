package rpc

import (
	"context"
	"encoding/json"
	"strings"
	"sync"

	"yishan/apps/cli/internal/apperror"
)

// Router dispatches JSON-RPC methods to namespace handlers. A dotted method
// ("workspace.create") routes to the handler registered for its namespace; a
// bare method ("list") routes to the handler registered under the exact
// method name; anything else falls through to the "system" handler. Methods
// registered with Register are looked up first by exact name.
type Router struct {
	mu       sync.RWMutex
	handlers map[string]Handler
	// methods is the typed method table (see Register). It is consulted
	// before the namespace handlers.
	methods map[string]methodEntry
	// tableNamespaces are the namespaces that have table methods; an unknown
	// method in one of them is not found instead of falling through to
	// "system".
	tableNamespaces map[string]bool
}

// NewRouter creates an empty router.
func NewRouter() *Router {
	return &Router{
		handlers:        make(map[string]Handler),
		methods:         make(map[string]methodEntry),
		tableNamespaces: make(map[string]bool),
	}
}

// Register binds a namespace (or bare method name) to a handler.
func (r *Router) Register(namespace string, handler Handler) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.handlers[namespace] = handler
}

// Call implements Handler: it routes the method and invokes the target
// handler. A remote connection may only call methods registered with
// AllowRemote.
func (r *Router) Call(ctx context.Context, connection *Connection, method string, params json.RawMessage) (any, error) {
	r.mu.RLock()
	entry, typed := r.methods[method]
	handler := r.route(method)
	r.mu.RUnlock()
	if connection.Remote() && !(typed && entry.info.Remote) {
		return nil, apperror.New(apperror.Forbidden, "method not available remotely: "+method)
	}
	if typed {
		return entry.call(ctx, connection, params)
	}
	if handler == nil {
		return nil, NewError(CodeMethodNotFound, "method not found: "+method)
	}
	return handler.Call(ctx, connection, method, params)
}

func (r *Router) route(method string) Handler {
	if ns, _, found := strings.Cut(method, "."); found {
		if handler, ok := r.handlers[ns]; ok {
			return handler
		}
	} else if handler, ok := r.handlers[method]; ok {
		return handler
	}
	if ns, _, found := strings.Cut(method, "."); found && r.tableNamespaces[ns] {
		return nil
	}
	return r.handlers["system"]
}
