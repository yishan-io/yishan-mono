package mcpservers

import (
	"context"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// runEvents captures the handlers watchRuns registers; the other API
// methods are not called.
type runEvents struct {
	extension.API
	toolStart func(context.Context, extension.ToolExecutionStartEvent) error
	settled   func(context.Context, extension.AgentSettledEvent) error
}

func (r *runEvents) OnToolExecutionStart(
	handler extension.ExtensionHandlerNoResult[extension.ToolExecutionStartEvent],
) func() {
	r.toolStart = handler
	return func() {}
}

func (r *runEvents) OnAgentSettled(handler extension.ExtensionHandlerNoResult[extension.AgentSettledEvent]) func() {
	r.settled = handler
	return func() {}
}

func (r *runEvents) run(t *testing.T, tools ...string) {
	t.Helper()
	ctx := context.Background()
	for _, tool := range tools {
		if err := r.toolStart(ctx, extension.ToolExecutionStartEvent{ToolName: tool}); err != nil {
			t.Fatal(err)
		}
	}
	if err := r.settled(ctx, extension.AgentSettledEvent{}); err != nil {
		t.Fatal(err)
	}
}

func TestWatchRuns_CallsHookAfterARunThatUsedTheServer(t *testing.T) {
	events := &runEvents{}
	calls := 0
	watchRuns(events, map[string]func(context.Context){"open-computer-use": func(context.Context) { calls++ }})

	events.run(t, "read", "mcp__open_computer_use__click", "mcp__open_computer_use__type_text")
	if calls != 1 {
		t.Fatalf("calls after a run using the server = %d, want 1", calls)
	}
	events.run(t, "read", "mcp__other__click")
	if calls != 1 {
		t.Fatalf("calls after a run without the server = %d, want still 1", calls)
	}
}

func TestWatchRuns_NoHooksRegistersNothing(t *testing.T) {
	events := &runEvents{}
	watchRuns(events, nil)
	if events.toolStart != nil || events.settled != nil {
		t.Fatal("handlers registered without hooks")
	}
}
