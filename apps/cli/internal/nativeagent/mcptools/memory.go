package mcptools

import (
	"os"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/memory"
	memorytool "yishan/apps/cli/internal/nativeagent/ext/memory"
	"yishan/apps/cli/internal/nativeagent/scope"
)

// claudeSessionEnvKey names the Claude Code session in the env of the
// processes it starts. It stays the starting session after /clear.
const claudeSessionEnvKey = "CLAUDE_CODE_SESSION_ID"

// RegisterMemory adds the Yishan agent's memory tools for a local session in
// projectID (only the user scope when empty), calling the daemon over caller.
// Saves record the agent as their actor, as the Yishan agent's do. The usage
// log names Claude Code and the session it started this server in.
func RegisterMemory(server *mcp.Server, caller memorytool.Caller, projectID string) {
	sc := scope.Scope{ProjectID: projectID, SessionID: os.Getenv(claudeSessionEnvKey)}
	for _, definition := range memorytool.Tools(memorytool.RPCBackend{Caller: caller}, sc, memory.AgentClaude) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, toolHandler(definition))
	}
}
