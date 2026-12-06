// Package mcpservers gives a Yishan agent session the tools of its MCP
// servers. PiG's MCP extension (coding/mcpext) connects the servers and
// registers their tools as mcp__<server>__<tool>; this package decides which
// servers a session gets (package mcpclient) and how the extension runs in
// the daemon: no terminal, no /mcp command, tools declared to the model.
package mcpservers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/MichaelKinsy/PiG/coding/mcpext"

	"yishan/apps/cli/internal/nativeagent/mcpclient"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/platform/version"
)

// clientName is how the agent introduces itself to servers.
const clientName = "yishan"

// ErrNotApproved is a project server the user has not approved.
var ErrNotApproved = errors.New("waiting for approval in Yishan's settings")

// errManagedInSettings refuses the extension's own config edits: Yishan
// edits MCP servers in its settings.
var errManagedInSettings = errors.New("MCP servers are managed in Yishan's settings")

// Deps are what every session's extension shares.
type Deps struct {
	// AgentDir holds the user's mcp.json and the extension's log.
	AgentDir string
	// Approvals gates the project's servers.
	Approvals *mcpclient.Approvals
	// Credentials holds the servers' OAuth sign-ins.
	Credentials *mcpext.McpOAuthCredentialStore
	// Builtins are Yishan's own servers.
	Builtins Builtins
}

// Builtins are the MCP servers Yishan provides itself.
type Builtins struct {
	// Servers lists them, name to settings in the mcp.json shape, when a
	// session loads its servers; nil lists none. A configured server of the
	// same name replaces one.
	Servers func() map[string]json.RawMessage
	// RunSettled is called, by server name, once a run that called one of
	// that server's tools has settled, whoever configured the server.
	RunSettled map[string]func(context.Context)
}

// NewDeps keeps approvals and sign-ins in the agent home, the sign-ins
// encrypted by sealer; a nil sealer keeps them in PiG's plain mcp-auth.json.
func NewDeps(agentDir string, sealer Sealer, builtins Builtins) Deps {
	credentials := mcpext.NewMcpOAuthCredentialStore(agentDir)
	if sealer != nil {
		credentials = mcpext.NewMcpOAuthCredentialStoreWithBackend(newSealedStorage(agentDir, sealer), agentDir)
	}
	return Deps{
		AgentDir:    agentDir,
		Approvals:   mcpclient.NewApprovals(agentDir),
		Credentials: credentials,
		Builtins:    builtins,
	}
}

// discover is the servers a session in cwd is configured with: the user's,
// the project's and Yishan's own.
func discover(deps Deps, cwd string) mcpclient.Discovery {
	discovery := mcpclient.Discover(deps.AgentDir, cwd)
	if deps.Builtins.Servers != nil {
		discovery.AddBuiltins(deps.Builtins.Servers())
	}
	return discovery
}

// Extension connects the MCP servers of a session working in sc.CWD.
func Extension(deps Deps, sc scope.Scope) extension.InlineExtension {
	factory := mcpext.Factory(options(deps, sc))
	return extension.NamedInlineExtension{
		Name:   "mcp",
		Hidden: true,
		Factory: func(api extension.API) error {
			factory(&adapter{api: api})
			watchRuns(api, deps.Builtins.RunSettled)
			return nil
		},
	}
}

func options(deps Deps, sc scope.Scope) mcpext.Options {
	noCodemode := false
	return mcpext.Options{
		AgentDir:      deps.AgentDir,
		Credentials:   deps.Credentials,
		ClientName:    clientName,
		ClientVersion: version.Version,
		LoadConfig: func(context.Context) mcpext.LoadedMcpConfig {
			loaded := LoadConfig(deps, sc)
			loaded.AutoEnableCodemode = &noCodemode
			return loaded
		},
		UpdateConfig: func(mcpext.McpServerEntry, mcpext.McpServerConfigPatch) error { return errManagedInSettings },
	}
}

// LoadConfig lists the servers a session in sc connects: Yishan's own, the
// user's, and the project's the user approved, of those the session wants (see wantsServer).
// A server whose exposure is not set declares its tools to the model, since
// the session has neither the codemode nor the tool_search tool that PiG's
// default exposure needs.
func LoadConfig(deps Deps, sc scope.Scope) mcpext.LoadedMcpConfig {
	discovery := discover(deps, sc.CWD)
	var loaded mcpext.LoadedMcpConfig
	for _, fileErr := range discovery.FileErrors {
		loaded.Errors = append(loaded.Errors, fileErr.Error())
	}
	for _, server := range discovery.Servers {
		if !wantsServer(sc, server.Name) {
			continue
		}
		entry, err := entryFor(deps, server)
		if err != nil {
			loaded.Errors = append(loaded.Errors, err.Error())
			continue
		}
		loaded.Servers = append(loaded.Servers, entry)
	}
	return loaded
}

func entryFor(deps Deps, server mcpclient.Server) (mcpext.McpServerEntry, error) {
	if server.Err != nil {
		return mcpext.McpServerEntry{}, server.Err
	}
	approved, err := deps.Approvals.Approved(server)
	if err != nil {
		return mcpext.McpServerEntry{}, err
	}
	if !approved {
		return mcpext.McpServerEntry{}, fmt.Errorf("MCP server %q in %s: %w", server.Name, server.File, ErrNotApproved)
	}
	config := server.Config
	if config.Exposure == "" {
		config.Exposure = extension.McpExposureDirect
	}
	return mcpext.McpServerEntry{Name: server.Name, Config: config, Source: server.File, Scope: entryScope(server)}, nil
}

// entryScope is the extension's name for where a server comes from.
func entryScope(server mcpclient.Server) string {
	if server.Scope == mcpclient.ScopeProject {
		return "project"
	}
	return "global"
}
