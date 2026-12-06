package browser

import (
	"context"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	browsersvc "yishan/apps/cli/internal/browser"
	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

// maxResultBytes bounds a result's text, as pi's truncateHead does by default.
const maxResultBytes = 50 * 1024

var errNoWorkspace = errors.New("the browser tools work on a workspace's tabs, and this session has no workspace")

const tabNote = " Without tabId it uses the workspace's browser tab the user saw last."

const localNote = " (localhost, 127.0.0.1, *.localhost, *.local, this machine's addresses); other sites are refused."

type operations struct {
	backend     Backend
	workspaceID string
}

type tool struct {
	name, label, description string
	run                      func(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error)
}

func (o operations) tools() []extension.ToolDefinition {
	tools := []tool{
		{"browser_list", "List Browser Tabs", "List the browser tabs of this workspace in the Yishan app: id, " +
			"title, address, and whether it is on screen.", o.runList},
		{"browser_open", "Open Page", "Open a URL in a browser tab of this workspace and wait for it to load. " +
			"A tab already at that address reloads (use it to see a change), else the named tab, a blank tab or a " +
			"new one loads it. The user sees the tab. Returns the load's errors so far.", o.runOpen},
		{"browser_reload", "Reload Page", "Reload a browser tab and wait for it to load." + tabNote, o.runReload},
		{"browser_console", "Read Console", "Read a browser tab's console: console calls, uncaught exceptions " +
			"and browser messages (failed loads, violations) of the current page load, newest last." + tabNote,
			o.runConsole},
		{"browser_network", "Read Network", "List a browser tab's network requests of the current page load, " +
			"each with method, URL, status, resource type and duration in ms. By default only failed ones (no " +
			"response, or a status of 400 or more); pass failedOnly false for every request, for example to find " +
			"slow ones. With requestId it reads that request's response body." + tabNote, o.runNetwork},
		{"browser_snapshot", "Read Page Snapshot", "Read a browser tab's page as its accessibility tree: roles, " +
			"names, states, one per line, indented; controls carry [ref=N] for browser_click and browser_type. " +
			"Use a selector for one part of a large page." + tabNote,
			o.runSnapshot},
		{"browser_screenshot", "Capture Page", "Capture a browser tab as an image: what is on screen, the whole " +
			"page, or one element (selector). A tab that is not on screen is shown first." + tabNote, o.runScreenshot},
		{"browser_eval", "Run Page Script", "Run a JavaScript expression in a browser tab's page and return its " +
			"value as JSON (a promise is awaited). Only on local development pages" + localNote + tabNote,
			o.runEvaluate},
		{"browser_click", "Click Element", "Click an element of a browser tab's page with the mouse, by the ref " +
			"browser_snapshot gave it. The tab is shown first. Waits briefly for a page load the click starts, " +
			"then returns where the page is and its errors so far. Only on local development pages" + localNote +
			tabNote, o.runClick},
		{"browser_type", "Type Text", "Type text into an element of a browser tab's page (an input, a textarea, " +
			"an editable element), by the ref browser_snapshot gave it: inserted at the caret, or replacing the " +
			"contents with clear; submit presses Enter. The tab is shown first. Only on local development pages" +
			localNote + tabNote, o.runType},
	}
	definitions := make([]extension.ToolDefinition, 0, len(tools))
	for _, t := range tools {
		definitions = append(definitions, t.definition())
	}
	return definitions
}

func (t tool) definition() extension.ToolDefinition {
	return extension.ToolDefinition{
		Name: t.name, Label: t.label, Description: t.description, Parameters: toolschema.Load(schemas, t.name),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			result, err := t.run(ctx, raw)
			if err != nil {
				return extension.AgentToolResult{}, fmt.Errorf("%s: %w", t.name, err)
			}
			return result, nil
		},
	}
}

// call runs one op on tabID (empty: the tab seen last) and decodes its result.
func call[Out any](ctx context.Context, o operations, op browsersvc.Op, tabID string, args any) (Out, error) {
	var out Out
	if o.workspaceID == "" {
		return out, errNoWorkspace
	}
	raw, err := o.backend.Call(ctx, browsersvc.Call{WorkspaceID: o.workspaceID, TabID: tabID, Op: op, Args: args})
	if err != nil {
		return out, err
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, fmt.Errorf("read the browser's %s result: %w", op, err)
	}
	return out, nil
}

func decode[In any](raw json.RawMessage) (In, error) {
	var in In
	if len(raw) == 0 {
		return in, nil
	}
	if err := json.Unmarshal(raw, &in); err != nil {
		return in, fmt.Errorf("invalid arguments: %w", err)
	}
	return in, nil
}

// textResult is a text result, cut at maxResultBytes, with details for the transcript.
func textResult(text string, details any) extension.AgentToolResult {
	if len(text) > maxResultBytes {
		limit := maxResultBytes
		for limit > 0 && text[limit]&0xC0 == 0x80 {
			limit--
		}
		text = text[:limit] + "\n… (cut short)"
	}
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		Details: details,
	}
}

func imageResult(text string, shot screenshotResult) (extension.AgentToolResult, error) {
	if _, err := base64.StdEncoding.DecodeString(shot.Data); err != nil || shot.Data == "" {
		return extension.AgentToolResult{}, errors.New("the browser returned no image")
	}
	details := map[string]any{"tabId": shot.TabID, "width": shot.Width, "height": shot.Height}
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{
			ai.TextContent{Text: text}, ai.ImageContent{Data: shot.Data, MimeType: shot.MimeType},
		},
		Details: details,
	}, nil
}
