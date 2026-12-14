// Package writelimits applies the user's write limits (package sandbox) to a
// Yishan agent session: its shell runs in a sandbox, and its file tools are
// checked before they write. It also tells the model why a write failed.
package writelimits

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync/atomic"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/sandbox"
)

// advice ends what the model reads about a blocked write. Without it the
// model tries other ways, and gives the user wrong advice.
const advice = "Retrying, or another tool or command, does not change it. If the write is needed, tell the user " +
	"that Yishan blocked it and name the folder. They can allow the folder in Yishan under Settings > Write " +
	"Limits; that applies from your next call on."

// blockedCommandHint follows the output of a command that macOS refused
// something.
const blockedCommandHint = "[Yishan's write limits are on: macOS refuses every write outside the workspace, the " +
	"project's context folder and Git data (except Git hooks), temporary folders, caches, and the folders the user " +
	"allowed. This is the likely cause of \"operation not permitted\" here. Programs that start a sandbox of their " +
	"own, such as Electron, Chromium without --no-sandbox and swift build, cannot run at all while the limits are " +
	"on. " + advice + "]"

// refusedOperation matches the output of a command that macOS refused
// something.
var refusedOperation = regexp.MustCompile(`(?i)operation not permitted|\bEPERM\b`)

// Guard holds one session to its write limits.
type Guard struct {
	limits *sandbox.Session
	cwd    string
	// enforced is whether the last command was prepared to block writes.
	enforced atomic.Bool
	// notice is the last one shown, so each is shown once.
	notice atomic.Pointer[string]
	// pending is a notice the next command's result shows.
	pending atomic.Pointer[string]
}

// New guards a session working in sc. Nil limits guard nothing.
func New(limits *sandbox.Session, sc scope.Scope) *Guard { return &Guard{limits: limits, cwd: sc.CWD} }

// Extension checks the session's tool calls.
func (g *Guard) Extension() extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "write-limits",
		Hidden: true,
		Factory: func(api extension.API) error {
			if g.limits == nil {
				return nil
			}
			api.OnToolCall(g.beforeCall)
			api.OnToolResult(g.afterCall)
			return nil
		},
	}
}

func (g *Guard) beforeCall(
	ctx context.Context, event extension.ToolCallEvent,
) (extension.ToolCallEventResult, error) {
	call, ok := event.(extension.CustomToolCallEvent)
	if !ok {
		return extension.ToolCallEventResult{}, nil
	}
	var err error
	switch call.ToolName {
	case "bash":
		err = g.prepareShell(ctx)
	case "edit", "write":
		err = g.checkFileTool(ctx, call)
	}
	if err != nil {
		return extension.ToolCallEventResult{Block: true, Reason: err.Error()}, nil
	}
	return extension.ToolCallEventResult{}, nil
}

func (g *Guard) prepareShell(ctx context.Context) error {
	run, err := g.limits.PrepareShell(ctx)
	if err != nil {
		return fmt.Errorf("the command did not run, because Yishan could not apply the user's write limits. "+
			"Tell the user: %w", err)
	}
	g.enforced.Store(run.Enforced)
	if last := g.notice.Swap(&run.Notice); run.Notice != "" && (last == nil || *last != run.Notice) {
		g.pending.Store(&run.Notice)
	}
	return nil
}

// checkFileTool checks the path of PiG's edit and write tools. A path that
// PiG does not take literally is replaced by the one checked, so the tool
// writes exactly that.
func (g *Guard) checkFileTool(ctx context.Context, call extension.CustomToolCallEvent) error {
	input, _ := call.Input["path"].(string)
	path, isLiteral, err := resolve(input, g.cwd)
	if err != nil {
		return err
	}
	if err := g.CheckWrite(ctx, call.ToolName, path); err != nil {
		return err
	}
	if !isLiteral {
		call.Input["path"] = path
	}
	return nil
}

// CheckWrite returns why tool may not write path, as the model reads it, or
// nil. The path is absolute.
func (g *Guard) CheckWrite(ctx context.Context, tool, path string) error {
	allowed, err := g.limits.CheckWrite(ctx, tool, path)
	if err != nil {
		return fmt.Errorf("nothing was written, because Yishan could not check the user's write limits. "+
			"Tell the user: %w", err)
	}
	if !allowed {
		return errors.New("Yishan blocked the write to " + path + ": the folder is outside the ones the user lets " +
			"you write. " + advice)
	}
	return nil
}

// afterCall adds to a command's output why a write failed.
func (g *Guard) afterCall(_ context.Context, event extension.ToolResultEvent) (extension.ToolResultEventResult, error) {
	result, ok := event.(extension.CustomToolResultEvent)
	if !ok || result.ToolName != "bash" {
		return extension.ToolResultEventResult{}, nil
	}
	var notes []any
	if notice := g.pending.Swap(nil); notice != nil {
		notes = append(notes, ai.TextContent{Text: "[" + *notice + "]"})
	}
	if g.enforced.Load() && refusedOperation.MatchString(textOf(result.Content)) {
		notes = append(notes, ai.TextContent{Text: blockedCommandHint})
	}
	if notes == nil {
		return extension.ToolResultEventResult{}, nil
	}
	return extension.ToolResultEventResult{Content: append(append([]any{}, result.Content...), notes...)}, nil
}

// textOf joins a result's text blocks.
func textOf(content []any) string {
	var text strings.Builder
	for _, block := range content {
		switch block := block.(type) {
		case ai.TextContent:
			text.WriteString(block.Text + "\n")
		case *ai.TextContent:
			text.WriteString(block.Text + "\n")
		case map[string]any:
			value, _ := block["text"].(string)
			text.WriteString(value + "\n")
		}
	}
	return text.String()
}
