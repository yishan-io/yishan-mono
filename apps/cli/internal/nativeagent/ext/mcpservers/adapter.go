package mcpservers

import (
	"context"
	"fmt"
	"sync/atomic"

	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/MichaelKinsy/PiG/coding/mcpext"
)

// adapter is the mcpext.API over the extension API an inline factory gets.
// It follows PiG's own adapter, which mcpext keeps unexported (its
// CreateMcpExtension drops the *mcpext.Extension a host needs).
//
// The extension registers tools from goroutines it owns, after the handler
// that started them returned; a registration that fails is shown through the
// context of the latest event, since the call has no error to return.
type adapter struct {
	api     extension.API
	context atomic.Pointer[extension.Context]
}

var _ mcpext.API = (*adapter)(nil)

func (a *adapter) track(ctx context.Context) {
	if c := extension.FromContext(ctx); c != nil {
		a.context.Store(c)
	}
}

// OnSessionStart registers a handler that returns without awaiting: the
// extension connects its servers in the background.
func (a *adapter) OnSessionStart(handler func(ctx context.Context, evt extension.SessionStartEvent) error) {
	extension.OnSessionStartReturningWithoutAwait(
		a.api,
		func(ctx context.Context, evt extension.SessionStartEvent) error {
			a.track(ctx)
			return handler(ctx, evt)
		},
	)
}

// beforeAgentStartHandler is the extension's before_agent_start handler.
type beforeAgentStartHandler = func(
	ctx context.Context, evt extension.BeforeAgentStartEvent,
) (extension.BeforeAgentStartEventResult, error)

func (a *adapter) OnBeforeAgentStart(handler beforeAgentStartHandler) {
	a.api.OnBeforeAgentStart(
		func(ctx context.Context, evt extension.BeforeAgentStartEvent) (extension.BeforeAgentStartEventResult, error) {
			a.track(ctx)
			return handler(ctx, evt)
		})
}

func (a *adapter) OnToolCall(
	handler func(ctx context.Context, evt extension.ToolCallEvent) (extension.ToolCallEventResult, error),
) {
	a.api.OnToolCall(func(ctx context.Context, evt extension.ToolCallEvent) (extension.ToolCallEventResult, error) {
		a.track(ctx)
		return handler(ctx, evt)
	})
}

func (a *adapter) OnTurnStart(handler func(ctx context.Context, evt extension.TurnStartEvent) error) {
	a.api.OnTurnStart(func(ctx context.Context, evt extension.TurnStartEvent) error {
		a.track(ctx)
		return handler(ctx, evt)
	})
}

func (a *adapter) OnMcpServersChange(handler func(ctx context.Context, evt extension.McpServersChangeEvent) error) {
	a.api.OnMcpServersChange(func(ctx context.Context, evt extension.McpServersChangeEvent) error {
		a.track(ctx)
		return handler(ctx, evt)
	})
}

func (a *adapter) OnSessionShutdown(handler func(ctx context.Context, evt extension.SessionShutdownEvent) error) {
	a.api.OnSessionShutdown(func(ctx context.Context, evt extension.SessionShutdownEvent) error {
		a.track(ctx)
		return handler(ctx, evt)
	})
}

// RegisterCommand leaves out the extension's /mcp command: Yishan manages
// MCP servers in its settings, not in a session's terminal view.
func (a *adapter) RegisterCommand(string, extension.CommandOptions) {}

func (a *adapter) RegisterToolRenderer(resolver extension.ToolRendererResolver) {
	a.api.RegisterToolRenderer(resolver)
}

func (a *adapter) RegisterTool(definition extension.ToolDefinition) {
	defer func() {
		if recovered := recover(); recovered != nil {
			a.notifyError(fmt.Sprintf("MCP tool %s could not be registered: %v", definition.Name, recovered))
		}
	}()
	a.api.RegisterTool(withUserNotices(definition))
}

// toolBatchRegistrar is a runner that registers several tools as one change.
type toolBatchRegistrar interface {
	RegisterTools(tools []extension.ToolDefinition) []error
}

// RegisterTools registers a server's tools as one change when the runner
// can, so no prompt sees part of them.
func (a *adapter) RegisterTools(definitions []extension.ToolDefinition) {
	batch, ok := a.api.(toolBatchRegistrar)
	if !ok {
		for _, definition := range definitions {
			a.RegisterTool(definition)
		}
		return
	}
	defer func() {
		if recovered := recover(); recovered != nil {
			a.notifyError(fmt.Sprintf("MCP tools could not be registered: %v", recovered))
		}
	}()
	wrapped := make([]extension.ToolDefinition, len(definitions))
	for i, definition := range definitions {
		wrapped[i] = withUserNotices(definition)
	}
	for i, err := range batch.RegisterTools(wrapped) {
		if err != nil {
			a.notifyError(fmt.Sprintf("MCP tool %s could not be registered: %v", definitions[i].Name, err))
		}
	}
}

func (a *adapter) notifyError(message string) {
	if c := a.context.Load(); c != nil {
		if ui, err := c.UI(); err == nil {
			ui.Notify(message, "error")
		}
	}
}

func (a *adapter) GetAllTools() []extension.ToolInfo { return a.api.GetAllTools() }

func (a *adapter) GetActiveTools() []string { return a.api.GetActiveTools() }

func (a *adapter) SetActiveTools(names []string) { a.api.SetActiveTools(names) }

func (a *adapter) GetMcpServers() []extension.RegisteredMcpServer { return a.api.GetMcpServers() }
