// Package lsp is the Yishan agent's native LSP tools: lsp_diagnostics and
// lsp_fix, with pi-lsp's names, inputs, results and result details. Each call
// starts a language server for the work, then shuts it down and kills its
// process tree; no server outlives a call. Servers come from a built-in
// catalog and the user's ~/.yishan/agent/lsp.json; a project's own config is
// never read, because it could run arbitrary commands.
package lsp

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

// WriteCheck returns why a tool may not write the file at an absolute path, or
// nil.
type WriteCheck func(ctx context.Context, tool, path string) error

// Extension registers the LSP tools for a session working in cwd. The user's
// server config is read from agentDir on every call. mayWrite is asked before
// lsp_fix saves a file.
func Extension(agentDir, cwd string, mayWrite WriteCheck) extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "lsp",
		Hidden: true,
		Factory: func(api extension.API) error {
			api.RegisterTool(diagnosticsDefinition(agentDir, cwd))
			api.RegisterTool(fixDefinition(agentDir, cwd, mayWrite))
			return nil
		},
	}
}

func diagnosticsDefinition(agentDir, cwd string) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name:  "lsp_diagnostics",
		Label: "LSP: Diagnostics",
		Description: "Run LSP diagnostics (lint/type errors) on files or directories via a configured server " +
			"such as biome or gopls. Use after editing files for fast, file-scoped feedback before slower " +
			"repo-wide checks.",
		PromptSnippet: "Run LSP diagnostics on changed files via the configured server",
		PromptGuidelines: []string{
			"Use lsp_diagnostics after editing a file to catch lint and type issues scoped to that file; it is " +
				"faster than a full repo check and works where no repo check script exists.",
			"Pass the specific files you changed in paths rather than scanning the whole workspace when you " +
				"know the scope.",
			"Use the server parameter only when the user asks for a specific configured LSP server or multiple " +
				"servers match the same extension.",
			"If a configured server command is missing, report the configuration error and suggest installing " +
				"it or updating the server's command in " + userConfigLabel + ".",
		},
		Parameters: toolschema.Load(schemas, "lsp_diagnostics"),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return executeDiagnostics(ctx, agentDir, cwd, raw)
		},
	}
}

func fixDefinition(agentDir, cwd string, mayWrite WriteCheck) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name:  "lsp_fix",
		Label: "LSP: Fix",
		Description: "Apply LSP source fixes to a file, e.g. biome safe fixes or organize imports, and " +
			"optionally write them back.",
		PromptSnippet: "Apply configured LSP source fixes to a file",
		PromptGuidelines: []string{
			"Use lsp_fix when lsp_diagnostics reports fixable diagnostics on a file, or when the file needs " +
				"import organization.",
			"Pass write: true to persist the fix; without it the result is a preview of the edits.",
			"Use kind when the server needs a specific source action kind such as source.organizeImports.",
		},
		Parameters: toolschema.Load(schemas, "lsp_fix"),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return executeFix(ctx, agentDir, cwd, raw, mayWrite)
		},
	}
}

func textResult(text string, details any) extension.AgentToolResult {
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		Details: details,
	}
}

// routeDetails is one route's entry in the lsp_diagnostics details.
type routeDetails struct {
	Server  string     `json:"server"`
	Reason  string     `json:"reason"`
	Files   []string   `json:"files"`
	Details runDetails `json:"details"`
}

type skippedDetails struct {
	Server string   `json:"server"`
	Reason string   `json:"reason"`
	Files  []string `json:"files"`
}

type diagnosticsDetails struct {
	Root    string           `json:"root"`
	Skipped []skippedDetails `json:"skipped"`
	Routes  []routeDetails   `json:"routes"`
}

func decodeParams(tool string, raw json.RawMessage, into any) error {
	if len(raw) == 0 {
		raw = json.RawMessage("{}")
	}
	if err := json.Unmarshal(raw, into); err != nil {
		return fmt.Errorf("%s: decode params: %w", tool, err)
	}
	return nil
}

func executeDiagnostics(
	ctx context.Context, agentDir, cwd string, raw json.RawMessage,
) (extension.AgentToolResult, error) {
	var params diagnosticParams
	if err := decodeParams("lsp_diagnostics", raw, &params); err != nil {
		return extension.AgentToolResult{}, err
	}
	config, err := loadRuntime(agentDir)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	selected, err := selectDiagnosticRoutes(config.servers, params, cwd, defaultFileLimit)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	details := diagnosticsDetails{Root: selected.root, Skipped: []skippedDetails{}, Routes: []routeDetails{}}
	var sections []string
	for _, r := range selected.routes {
		text, run, err := runDiagnostics(ctx, r.server, selected.root, r.files, config.timeout)
		if err != nil {
			return extension.AgentToolResult{}, err
		}
		sections = append(sections, r.reason+"\n\n"+text)
		details.Routes = append(details.Routes, routeDetails{r.server.name, r.reason, r.files, run})
	}
	var names []string
	for _, r := range selected.skipped {
		details.Skipped = append(details.Skipped, skippedDetails{r.server.name, r.reason, r.files})
		names = append(names, r.server.name)
	}
	if reportSkippedServers(selected.skipped, len(details.Routes), params.Paths, selected.root) {
		sections = append(sections, "Skipped unavailable default LSP server(s): "+strings.Join(names, ", ")+".")
	}
	return textResult(strings.Join(sections, "\n\n---\n\n"), details), nil
}

func executeFix(
	ctx context.Context, agentDir, cwd string, raw json.RawMessage, mayWrite WriteCheck,
) (extension.AgentToolResult, error) {
	var params fixParams
	if err := decodeParams("lsp_fix", raw, &params); err != nil {
		return extension.AgentToolResult{}, err
	}
	config, err := loadRuntime(agentDir)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	root, server, err := selectFixServer(config.servers, params, cwd)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	text, details, err := runFix(ctx, server, root, params, config.timeout, mayWrite)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(text, details), nil
}

// Definitions lists the tools the extension registers, as a settings page
// shows them; they are not for running.
func Definitions() []extension.ToolDefinition {
	return []extension.ToolDefinition{diagnosticsDefinition("", ""), fixDefinition("", "", nil)}
}
