package mcpservers

import (
	"context"
	"fmt"
	"time"

	"github.com/MichaelKinsy/PiG/coding/mcpext"
	pigmcp "github.com/MichaelKinsy/PiG/mcp"

	"yishan/apps/cli/internal/platform/version"
)

// probeTimeout bounds connecting a server to probe it; a stdio server may
// first download its package.
const probeTimeout = time.Minute

// Probe is what connecting a server once found.
type Probe struct {
	// State is the connection's state: connected, needs-auth or failed.
	State string
	// Error is why it did not connect.
	Error        string
	Tools        []ProbedTool
	Instructions string
}

// ProbedTool is a tool of a probed server.
type ProbedTool struct {
	// Name is the server's name of the tool; ToolName is the model's, which
	// role allowlists name.
	Name, ToolName, Description string
}

// ProbeServer connects the server as a session in cwd would, lists its tools
// and disconnects. A project server must be approved, since connecting runs
// its command or reaches its URL.
func ProbeServer(ctx context.Context, deps Deps, cwd, name string) (Probe, error) {
	entry, err := findEntry(deps, cwd, name)
	if err != nil {
		return Probe{}, err
	}
	connection, err := mcpext.NewConnection(mcpext.ConnectionOptions{
		Entry: entry, Cwd: cwd, CreateTransport: mcpext.CreateDefaultTransport, Credentials: deps.Credentials,
		ClientName: clientName, ClientVersion: version.Version,
	})
	if err != nil {
		return Probe{}, fmt.Errorf("MCP server %q: %w", name, err)
	}
	defer connection.Close()
	ctx, cancel := context.WithTimeout(ctx, probeTimeout)
	defer cancel()
	probe := Probe{}
	if _, err := connection.GetClient(ctx); err != nil {
		probe.Error = err.Error()
	}
	probe.State = string(connection.State())
	if probe.Error == "" {
		probe.Error = connection.Error()
	}
	if connection.State() == mcpext.StateNeedsAuth {
		// The state says it all; the error would name the /mcp command.
		probe.Error = ""
	}
	probe.Error = UserNotice(probe.Error)
	probe.Instructions = connection.Instructions()
	taken := map[string]bool{}
	for _, tool := range connection.Tools() {
		toolName := pigmcp.CreateMcpToolName(name, tool.Name, func(candidate string) bool { return taken[candidate] })
		taken[toolName] = true
		probe.Tools = append(
			probe.Tools,
			ProbedTool{Name: tool.Name, ToolName: toolName, Description: tool.Description},
		)
	}
	return probe, nil
}
