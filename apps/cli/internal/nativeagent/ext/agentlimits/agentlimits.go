// Package agentlimits applies the user's write and network limits (package
// sandbox) to a Yishan agent session: its shell runs in a sandbox, and its
// file and web tools are checked before they write or connect. It also tells
// the model why something was refused.
package agentlimits

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync/atomic"

	"github.com/Pi-in-Go/PiG/ai"
	"github.com/Pi-in-Go/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/sandbox"
)

// advice ends what the model reads about a blocked write. Without it the
// model tries other ways, and gives the user wrong advice.
const advice = "Retrying, or another tool or command, does not change it. If the write is needed, tell the user " +
	"that Yishan blocked it and name the folder. They can allow the folder in this chat, or in Yishan under " +
	"Settings > Agent Limits; that applies from your next call on."

// blockedCommandHint follows the output of a command that macOS refused
// something.
const blockedCommandHint = "[Yishan's write limits are on: macOS refuses every write outside the workspace, the " +
	"project's context folder and Git data (except Git hooks), temporary folders, caches, and the folders the user " +
	"allowed. This is the likely cause of \"operation not permitted\" here. Programs that start a sandbox of their " +
	"own, such as Electron, Chromium without --no-sandbox and swift build, cannot run at all while the limits are " +
	"on. " + advice + "]"

// networkAdvice is advice for a refused domain.
const networkAdvice = "Retrying, or another tool or program, does not change it. If it is needed, tell the user that " +
	"Yishan blocked it and name the domain. They can allow the domain in this chat, or in Yishan under Settings > " +
	"Agent Limits; that applies at once."

// blockedConnectionHint follows the output of a command that macOS refused
// something, as it does when a program connects past the proxy.
const blockedConnectionHint = "[Yishan's network limits are on: programs reach the internet only through the proxy " +
	"in HTTPS_PROXY, and macOS refuses every other connection except to this computer. That can be the cause of " +
	"\"operation not permitted\" on a connection here. Git over SSH is set up for the proxy; other SSH commands and " +
	"programs that ignore the proxy variables cannot connect, whichever domains are allowed. Programs that start a " +
	"sandbox of their own, such as Electron, Chromium without --no-sandbox and swift build, cannot run at all while " +
	"the limits are on. If the user needs this, tell them.]"

// readOnlyAdvice ends what a read-only role reads about a refused write.
const readOnlyAdvice = "You run as a read-only role: you may read files and run commands, but nothing may change " +
	"files in the workspace or anywhere else except temporary folders and caches. Retrying, or another tool or " +
	"command, does not change it. Do not try to work around it: report the change you would make instead."

// readOnlyCommandHint follows the output of a read-only role's command that
// macOS refused something.
const readOnlyCommandHint = "[macOS refuses every write of this command outside temporary folders and caches, the " +
	"workspace included. This is the likely cause of \"operation not permitted\" here. A command that must write " +
	"in the workspace, such as a build or a test that writes its output there, cannot run. " + readOnlyAdvice +
	" Say which command could not run and why.]"

// refusedOperation matches the output of a command that macOS refused
// something.
var refusedOperation = regexp.MustCompile(`(?i)operation not permitted|\bEPERM\b`)

// Guard holds one session to its limits.
type Guard struct {
	limits *sandbox.Session
	cwd    string
	// readOnly is whether the session may not change files; it holds even
	// without limits.
	readOnly bool
	// blocks is what the last command was prepared to block.
	blocks atomic.Pointer[sandbox.Limits]
	// notice is the last one shown, so each is shown once.
	notice atomic.Pointer[string]
	// pending is a notice the next command's result shows.
	pending atomic.Pointer[string]
}

// New guards a session working in sc. Nil limits guard nothing, unless the
// session is read-only: its edits, writes and commands are then refused, as
// nothing can keep them from changing files.
func New(limits *sandbox.Session, sc scope.Scope, readOnly bool) *Guard {
	return &Guard{limits: limits, cwd: sc.CWD, readOnly: readOnly || limits.ReadOnly()}
}

// errNoReadOnlyLimits refuses a read-only session's writes and commands when
// there are no limits to hold it to. The model reads it as sentences.
var errNoReadOnlyLimits = errors.New( //nolint:staticcheck // read by the model
	"Yishan refused this, because it cannot keep it from changing files. " +
		readOnlyAdvice)

// Extension checks the session's tool calls.
func (g *Guard) Extension() extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "agent-limits",
		Hidden: true,
		Factory: func(api extension.API) error {
			if g.limits == nil && !g.readOnly {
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
	if g.readOnly && g.limits == nil {
		return errNoReadOnlyLimits
	}
	run, err := g.limits.PrepareShell(ctx)
	if err != nil && g.readOnly {
		return fmt.Errorf("the command did not run: you run as a read-only role, and Yishan could not start the "+
			"sandbox that keeps commands from writing. Tell the user: %w", err)
	}
	if err != nil {
		return fmt.Errorf("the command did not run, because Yishan could not apply the user's limits. "+
			"Tell the user: %w", err)
	}
	g.blocks.Store(&run.Blocks)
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
	if g.readOnly && g.limits == nil {
		return errNoReadOnlyLimits
	}
	allowed, err := g.limits.CheckWrite(ctx, tool, path)
	if err != nil {
		return fmt.Errorf("nothing was written, because Yishan could not check the user's write limits. "+
			"Tell the user: %w", err)
	}
	if !allowed && g.readOnly {
		return errors.New("Yishan blocked the write to " + path + ". " + readOnlyAdvice)
	}
	if !allowed {
		return errors.New("Yishan blocked the write to " + path + ": the folder is outside the ones the user lets " +
			"you write. " + advice)
	}
	return nil
}

// CheckDomain returns why a web tool may not reach host, as the model reads
// it, or nil.
func (g *Guard) CheckDomain(ctx context.Context, host string) error {
	allowed, err := g.limits.CheckDomain(ctx, host)
	if err != nil {
		return fmt.Errorf("nothing was requested, because Yishan could not check the user's network limits. "+
			"Tell the user: %w", err)
	}
	if !allowed {
		return errors.New(
			"Yishan blocked " + host + ": the user does not let agents reach this domain. " + networkAdvice,
		)
	}
	return nil
}

// afterCall adds to a command's output why a write or a connection failed.
func (g *Guard) afterCall(_ context.Context, event extension.ToolResultEvent) (extension.ToolResultEventResult, error) {
	result, ok := event.(extension.CustomToolResultEvent)
	if !ok || result.ToolName != "bash" {
		return extension.ToolResultEventResult{}, nil
	}
	var notes []any
	if notice := g.pending.Swap(nil); notice != nil {
		notes = append(notes, ai.TextContent{Text: "[" + *notice + "]"})
	}
	for _, hint := range g.hints(textOf(result.Content)) {
		notes = append(notes, ai.TextContent{Text: hint})
	}
	if notes == nil {
		return extension.ToolResultEventResult{}, nil
	}
	return extension.ToolResultEventResult{Content: append(append([]any{}, result.Content...), notes...)}, nil
}

// hints explains a command's failures from its output, and from the domains
// the proxy refused since the last command.
func (g *Guard) hints(output string) []string {
	var hints []string
	blocks := g.blocks.Load()
	if blocks != nil && refusedOperation.MatchString(output) {
		if blocks.Writes && g.readOnly {
			hints = append(hints, readOnlyCommandHint)
		} else if blocks.Writes {
			hints = append(hints, blockedCommandHint)
		}
		if blocks.Network {
			hints = append(hints, blockedConnectionHint)
		}
	}
	if refused := g.limits.TakeRefused(); len(refused) > 0 {
		hints = append(hints, "[Yishan's network limits are on, and the user does not let agents reach these domains, "+
			"which programs of yours just asked for: "+strings.Join(refused, ", ")+". "+networkAdvice+"]")
	}
	return hints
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
