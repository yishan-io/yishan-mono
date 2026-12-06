package mcpservers

import (
	"context"
	"strings"
	"sync"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// watchRuns calls hooks[server] once a run that called one of the server's
// tools has settled. A run is the agent's whole answer to a prompt, every
// model turn and tool call in it, like the "turn" of a host such as Codex.
func watchRuns(api extension.API, hooks map[string]func(context.Context)) {
	if len(hooks) == 0 {
		return
	}
	var mu sync.Mutex
	used := map[string]bool{}
	api.OnToolExecutionStart(func(_ context.Context, evt extension.ToolExecutionStartEvent) error {
		for server := range hooks {
			if strings.HasPrefix(evt.ToolName, Namespace(server)+"__") {
				mu.Lock()
				used[server] = true
				mu.Unlock()
			}
		}
		return nil
	})
	api.OnAgentSettled(func(ctx context.Context, _ extension.AgentSettledEvent) error {
		mu.Lock()
		servers := used
		used = map[string]bool{}
		mu.Unlock()
		for server := range servers {
			hooks[server](ctx)
		}
		return nil
	})
}
