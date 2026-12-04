package lsp

import (
	"encoding/json"
	"path/filepath"
)

// handleServerMessage records push diagnostics and answers server requests.
func (c *client) handleServerMessage(message rpcMessage) {
	if message.Method == "textDocument/publishDiagnostics" {
		var params struct {
			URI         string       `json:"uri"`
			Diagnostics []diagnostic `json:"diagnostics"`
		}
		if json.Unmarshal(message.Params, &params) == nil && params.URI != "" {
			c.tracker.register(params.URI, params.Diagnostics)
		}
		return
	}
	if len(message.ID) > 0 && message.Method != "" {
		c.answerServerRequest(message)
	}
}

// answerServerRequest answers configuration, workspace folder and capability
// registration requests, and refuses anything else.
func (c *client) answerServerRequest(message rpcMessage) {
	switch message.Method {
	case "workspace/configuration":
		var params struct {
			Items []struct {
				Section string `json:"section"`
			} `json:"items"`
		}
		_ = json.Unmarshal(message.Params, &params)
		values := make([]any, 0, len(params.Items))
		for _, item := range params.Items {
			if item.Section == "" {
				values = append(values, orEmpty(c.server.initialization))
			} else if value, ok := c.server.initialization[item.Section]; ok {
				values = append(values, value)
			} else {
				values = append(values, map[string]any{})
			}
		}
		c.transport.respond(message.ID, values)
	case "workspace/workspaceFolders":
		cwd := c.transport.cwd
		name := filepath.Base(cwd)
		c.transport.respond(message.ID, []any{map[string]any{"uri": directoryURI(cwd), "name": name}})
	case "client/registerCapability", "client/unregisterCapability":
		c.transport.respond(message.ID, nil)
	default:
		c.transport.respondError(message.ID, -32601, "Method not found: "+message.Method)
	}
}
