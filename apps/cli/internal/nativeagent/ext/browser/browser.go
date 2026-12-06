// Package browser is the browser tools: an agent reads and drives the browser
// tabs of its workspace in the Yishan desktop app (console, network,
// accessibility snapshot, screenshots), through the daemon's browser service.
// The Yishan agent calls the service directly; `yishan mcp` calls it over RPC.
package browser

import (
	"context"
	"encoding/json"

	"github.com/MichaelKinsy/PiG/coding/extension"

	browsersvc "yishan/apps/cli/internal/browser"
	"yishan/apps/cli/internal/nativeagent/scope"
)

// Backend runs a browser request; *browser.Service is one.
type Backend interface {
	Call(ctx context.Context, call browsersvc.Call) (json.RawMessage, error)
}

// Caller makes one daemon RPC call; *daemonclient.PersistentClient is one.
type Caller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// RPCBackend is the browser service of a daemon, reached over RPC.
type RPCBackend struct{ Caller Caller }

// Call runs the request with browser.call.
func (b RPCBackend) Call(ctx context.Context, call browsersvc.Call) (json.RawMessage, error) {
	args, err := json.Marshal(call.Args)
	if err != nil {
		return nil, err
	}
	params := browsersvc.CallParams{WorkspaceID: call.WorkspaceID, TabID: call.TabID, Op: call.Op, Args: args}
	var out json.RawMessage
	err = b.Caller.CallContext(ctx, browsersvc.MethodCall, params, &out)
	return out, err
}

// Extension registers the browser tools for a session working in sc.
func Extension(backend Backend, sc scope.Scope) extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "browser",
		Hidden: true,
		Factory: func(api extension.API) error {
			for _, tool := range Tools(backend, sc.WorkspaceID) {
				api.RegisterTool(tool)
			}
			return nil
		},
	}
}

// Tools returns the browser tools for the tabs of workspaceID; with no
// workspace they refuse every call.
func Tools(backend Backend, workspaceID string) []extension.ToolDefinition {
	return operations{backend: backend, workspaceID: workspaceID}.tools()
}

// Definitions lists the tools for the tool catalog.
func Definitions() []extension.ToolDefinition { return Tools(nil, "") }
