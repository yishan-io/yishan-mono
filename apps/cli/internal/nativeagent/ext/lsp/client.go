package lsp

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// client drives one short-lived language server process for one tool call.
type client struct {
	server       resolvedServer
	transport    *transport
	tracker      *tracker
	capabilities map[string]any
}

func newClient(server resolvedServer, cwd string, timeout time.Duration) *client {
	c := &client{server: server, tracker: newTracker(), capabilities: map[string]any{}}
	c.transport = newTransport(server.name, cwd, timeout)
	c.transport.onMessage = c.handleServerMessage
	c.transport.onClosed = func() { c.tracker.rejectAll(server.name + " LSP request cancelled.") }
	return c
}

func (c *client) start() error { return c.transport.start(c.server) }

// initialize completes the handshake. Capabilities are static because this
// spawn-per-call client cannot track dynamic registrations.
func (c *client) initialize(ctx context.Context, root string) error {
	rootURI := directoryURI(root)
	name := filepath.Base(root)
	if name == "" || name == "." || name == string(filepath.Separator) {
		name = "workspace"
	}
	response, err := c.transport.request(ctx, "initialize", map[string]any{
		"processId":             os.Getpid(),
		"rootUri":               rootURI,
		"workspaceFolders":      []any{map[string]any{"uri": rootURI, "name": name}},
		"initializationOptions": orEmpty(c.server.initialization),
		"capabilities":          clientCapabilities(),
	})
	if err != nil {
		return err
	}
	var result struct {
		Capabilities map[string]any `json:"capabilities"`
	}
	if len(response) > 0 {
		_ = json.Unmarshal(response, &result)
	}
	if result.Capabilities != nil {
		c.capabilities = result.Capabilities
	}
	if err := c.transport.notify("initialized", nil); err != nil {
		return err
	}
	if c.server.initialization != nil {
		return c.transport.notify("workspace/didChangeConfiguration",
			map[string]any{"settings": c.server.initialization})
	}
	return nil
}

// clientCapabilities are the static capabilities this client advertises.
func clientCapabilities() map[string]any {
	return map[string]any{
		"textDocument": map[string]any{
			"codeAction": map[string]any{
				"dynamicRegistration": false,
				"resolveSupport":      map[string]any{"properties": []string{"edit"}},
			},
			"diagnostic":         map[string]any{"dynamicRegistration": false, "relatedDocumentSupport": true},
			"publishDiagnostics": map[string]any{},
			"synchronization":    map[string]any{"didSave": true},
		},
		"workspace": map[string]any{
			"configuration":    true,
			"workspaceEdit":    map[string]any{"documentChanges": true},
			"workspaceFolders": true,
		},
	}
}

func orEmpty(values map[string]any) map[string]any {
	if values == nil {
		return map[string]any{}
	}
	return values
}

// didOpen opens a document in the server.
func (c *client) didOpen(uri, text, languageID string) error {
	return c.transport.notify("textDocument/didOpen", map[string]any{
		"textDocument": map[string]any{"uri": uri, "languageId": languageID, "version": 1, "text": text},
	})
}

// didClose closes a document if the server is still running.
func (c *client) didClose(uri string) {
	if c.transport.isRunning() {
		_ = c.transport.notify("textDocument/didClose", map[string]any{"textDocument": map[string]any{"uri": uri}})
	}
}

func truthy(value any) bool {
	if value == nil {
		return false
	}
	flag, isBool := value.(bool)
	return !isBool || flag
}

func (c *client) settle() time.Duration {
	if c.server.diagnosticsSettle > 0 {
		return c.server.diagnosticsSettle
	}
	return defaultSettle
}

// diagnostics returns a document's diagnostics: pulled when the server offers
// pull diagnostics, otherwise pushed, waiting for the settle and grace timing.
func (c *client) diagnostics(ctx context.Context, uri string) ([]diagnostic, error) {
	opts := waitOptions{settle: c.settle(), overall: c.transport.timeout, serverName: c.server.name}
	if !truthy(c.capabilities["diagnosticProvider"]) {
		opts.grace = c.server.pushGrace
		return c.tracker.wait(ctx, uri, opts)
	}
	// A provisional empty publication must not erase real diagnostics that
	// arrived before the pull.
	afterVersion := c.tracker.versionOf(uri)
	if c.tracker.hasDiagnostics(uri) {
		afterVersion--
	}
	response, err := c.transport.request(ctx, "textDocument/diagnostic",
		map[string]any{"textDocument": map[string]any{"uri": uri}})
	if err != nil {
		return nil, err
	}
	var result struct {
		Items []diagnostic `json:"items"`
	}
	if len(response) > 0 {
		if err := json.Unmarshal(response, &result); err != nil {
			return nil, fmt.Errorf("%s LSP returned invalid diagnostics: %w", c.server.name, err)
		}
	}
	if len(result.Items) > 0 || c.server.pullGrace == 0 {
		return result.Items, nil
	}
	opts.afterVersion, opts.grace = afterVersion, c.server.pullGrace
	opts.fallback, opts.hasFallback = result.Items, true
	return c.tracker.wait(ctx, uri, opts)
}

// codeActions requests the code actions of one kind for the whole document.
func (c *client) codeActions(
	ctx context.Context, uri, text string, diagnostics []diagnostic, kind string,
) ([]codeAction, error) {
	if diagnostics == nil {
		diagnostics = []diagnostic{}
	}
	response, err := c.transport.request(ctx, "textDocument/codeAction", map[string]any{
		"textDocument": map[string]any{"uri": uri},
		"range": lspRange{
			Start: position{},
			End:   offsetToPosition(text, len(toUnits(text))),
		},
		"context": map[string]any{"diagnostics": diagnostics, "only": []string{kind}},
	})
	if err != nil {
		return nil, err
	}
	var actions []codeAction
	if len(response) > 0 {
		if err := json.Unmarshal(response, &actions); err != nil {
			return nil, fmt.Errorf("%s LSP returned invalid code actions: %w", c.server.name, err)
		}
	}
	return actions, nil
}

// resolveActions resolves the actions that carry no edit, when the server
// advertised resolve support.
func (c *client) resolveActions(ctx context.Context, actions []codeAction) ([]codeAction, error) {
	provider, _ := c.capabilities["codeActionProvider"].(map[string]any)
	canResolve := provider["resolveProvider"] == true
	resolved := make([]codeAction, 0, len(actions))
	for _, action := range actions {
		if action.Edit != nil || !canResolve {
			resolved = append(resolved, action)
			continue
		}
		response, err := c.transport.request(ctx, "codeAction/resolve", action.raw)
		if err != nil {
			return nil, err
		}
		var result codeAction
		if len(response) == 0 || string(response) == "null" || json.Unmarshal(response, &result) != nil {
			result = action
		}
		resolved = append(resolved, result)
	}
	return resolved, nil
}

// shutdown asks the server to shut down and exit, then kills its process tree.
func (c *client) shutdown(ctx context.Context) {
	if c.transport.isRunning() {
		if _, err := c.transport.request(ctx, "shutdown", nil); err == nil {
			_ = c.transport.notify("exit", nil)
		}
	}
	c.close()
}

// close rejects pending work and kills the server process tree.
func (c *client) close() { c.transport.close() }
