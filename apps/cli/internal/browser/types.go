// Package browser lets agents use the browser tabs of the Yishan desktop app.
// The daemon has no browser: it sends each request to the desktop connection
// that attached as the browser host, which runs it on a tab of the workspace
// and answers with browser.respond.
package browser

import (
	"encoding/json"

	"yishan/apps/cli/internal/apperror"
)

const (
	// MethodAttachHost makes the calling connection the browser host.
	MethodAttachHost = "browser.attachHost"
	// MethodRespond answers a request the host received.
	MethodRespond = "browser.respond"
	// MethodCall runs a request for a client of the daemon (the tools of `yishan mcp`).
	MethodCall = "browser.call"
)

// Op is what a request asks the browser to do.
type Op string

const (
	// OpList lists the workspace's browser tabs.
	OpList Op = "list"
	// OpOpen opens a URL in a tab (reusing one that shows it) and waits for it to load.
	OpOpen Op = "open"
	// OpReload reloads a tab.
	OpReload Op = "reload"
	// OpConsole reads a tab's recent console entries.
	OpConsole Op = "console"
	// OpNetwork reads a tab's recent network requests.
	OpNetwork Op = "network"
	// OpResponseBody reads one recorded response body.
	OpResponseBody Op = "responseBody"
	// OpSnapshot reads a tab's accessibility tree as text.
	OpSnapshot Op = "snapshot"
	// OpScreenshot captures a tab.
	OpScreenshot Op = "screenshot"
	// OpEvaluate runs a script in a local development page.
	OpEvaluate Op = "evaluate"
	// OpClick clicks an element of a local development page.
	OpClick Op = "click"
	// OpType types into an element of a local development page.
	OpType Op = "type"
)

// Call is one request for the browser.
type Call struct {
	WorkspaceID string
	// TabID names the tab; empty means the workspace's most recently shown one.
	TabID string
	Op    Op
	// Args are the op's arguments, encoded as JSON.
	Args any
}

// Request is what the host receives (event topic eventbus.TopicBrowserAgentRequest).
type Request struct {
	RequestID   string          `json:"requestId"`
	WorkspaceID string          `json:"workspaceId"`
	TabID       string          `json:"tabId,omitempty"`
	Op          Op              `json:"op"`
	Args        json.RawMessage `json:"args"`
}

var (
	// ErrNoHost means no desktop app is connected to run browser requests.
	ErrNoHost = apperror.NewSentinel(apperror.ToolUnavailable,
		"the Yishan desktop app is not open, so its browser tabs cannot be used")
	// ErrHostGone means the desktop app disconnected before it answered.
	ErrHostGone = apperror.NewSentinel(apperror.ToolUnavailable,
		"the Yishan desktop app disconnected before the browser answered")
	// ErrTimeout means the desktop app did not answer in time.
	ErrTimeout = apperror.NewSentinel(apperror.Internal, "the browser did not answer in time")
	// errNotPending answers a response to a request that is not waiting.
	errNotPending = apperror.New(apperror.NotFound, "the browser request is no longer pending")
)
