package service

import "encoding/json"

// MCP servers of the Yishan agent: the user's, in the agent home's mcp.json,
// which these methods edit, and a project's, in its .mcp.json, which they
// only approve. A change applies to sessions opened after it.
const (
	MethodAgentSessionMcpListServers      = "agentSession.mcpListServers"
	MethodAgentSessionMcpProbeServer      = "agentSession.mcpProbeServer"
	MethodAgentSessionMcpSaveServer       = "agentSession.mcpSaveServer"
	MethodAgentSessionMcpRemoveServer     = "agentSession.mcpRemoveServer"
	MethodAgentSessionMcpSetServerEnabled = "agentSession.mcpSetServerEnabled"
	MethodAgentSessionMcpApproveServer    = "agentSession.mcpApproveServer"
	MethodAgentSessionMcpRevokeServer     = "agentSession.mcpRevokeServer"
)

const (
	// ReasonMcpInvalidConfig: the server's entry is not a valid configuration.
	ReasonMcpInvalidConfig AgentSessionErrorReason = "MCP_INVALID_CONFIG"
	// ReasonMcpNotUserServer: the user's mcp.json does not define the server.
	ReasonMcpNotUserServer AgentSessionErrorReason = "MCP_NOT_USER_SERVER"
)

type (
	// AgentSessionMcpListServersParams lists the servers of a session in
	// CWD; without CWD only the user's.
	AgentSessionMcpListServersParams struct {
		CWD string `json:"cwd,omitempty"`
	}
	AgentSessionMcpListServersResult struct {
		Servers []McpServerInfo `json:"servers"`
		// Errors are configuration files that cannot be read.
		Errors []string `json:"errors"`
	}
	// McpServerInfo is one configured server.
	McpServerInfo struct {
		Name string `json:"name"`
		// Scope is "user" or "project".
		Scope string `json:"scope"`
		File  string `json:"file"`
		// Config is the server's entry as the file has it.
		Config json.RawMessage `json:"config"`
		// Transport is "stdio" or "http"; empty when Error is set.
		Transport   string `json:"transport,omitempty"`
		Enabled     bool   `json:"enabled"`
		Description string `json:"description,omitempty"`
		// Approved is whether sessions connect it; a user server always is.
		Approved  bool `json:"approved"`
		UsesOAuth bool `json:"usesOAuth"`
		SignedIn  bool `json:"signedIn"`
		// ToolPrefix starts the names of its tools, as role allowlists name
		// them (mcp__<server>__).
		ToolPrefix string `json:"toolPrefix"`
		// Error is why the entry cannot be used.
		Error string `json:"error,omitempty"`
	}
	AgentSessionMcpProbeServerResult struct {
		// State is "connected", "needs-auth" or "failed".
		State        string          `json:"state"`
		Error        string          `json:"error,omitempty"`
		Tools        []McpServerTool `json:"tools"`
		Instructions string          `json:"instructions,omitempty"`
	}
	McpServerTool struct {
		// Name is the server's; ToolName is the model's, which role
		// allowlists name.
		Name        string `json:"name"`
		ToolName    string `json:"toolName"`
		Description string `json:"description,omitempty"`
	}
	// AgentSessionMcpSaveServerParams adds a server to the user's mcp.json or
	// replaces its entry with Config.
	AgentSessionMcpSaveServerParams struct {
		Server string          `json:"server"`
		Config json.RawMessage `json:"config"`
	}
	AgentSessionMcpRemoveServerResult struct {
		// Removed is whether the user's mcp.json defined the server.
		Removed bool `json:"removed"`
	}
	AgentSessionMcpSetServerEnabledParams struct {
		Server  string `json:"server"`
		Enabled bool   `json:"enabled"`
	}
)
