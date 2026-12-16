package delegation

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/Pi-in-Go/PiG/ai"
	"github.com/Pi-in-Go/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/prompt"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// ToolName is the tool a session delegates with.
const ToolName = prompt.AgentToolName

// schemas holds the Agent tool's input schema.
//
//go:embed schemas/*.json
var schemas embed.FS

// ErrBadCall is returned for an Agent call without a task, or without a role
// for a new subagent.
var ErrBadCall = errors.New("ys delegation: prompt is required, and agent unless continueRun is given")

// call is the Agent tool's input.
type call struct {
	Agent      string `json:"agent"`
	Prompt     string `json:"prompt"`
	Background bool   `json:"background"`
	// ContinueRun is a finished run whose subagent takes the task.
	ContinueRun string `json:"continueRun"`
}

// toolDetails is what the desktop's card reads from an Agent result.
type toolDetails struct {
	RunID          string `json:"runId"`
	ChildSessionID string `json:"childSessionId"`
	Role           string `json:"role"`
	Background     bool   `json:"background"`
	Status         Status `json:"status"`
	Cause          Cause  `json:"cause,omitempty"`
	Usage          *Usage `json:"usage,omitempty"`
}

// Extensions gives parent the Agent tool, and turns the roles the user
// mentions in a prompt into a hint to delegate to them; a subagent gets
// neither, as it does not delegate further. It fits session.OpenOptions.SelfExtensions.
func (r *Runner) Extensions(parent *session.Session) []extension.InlineExtension {
	if parent.Child() != nil {
		return nil
	}
	return []extension.InlineExtension{extension.NamedInlineExtension{
		Name:   "subagent",
		Hidden: true,
		Factory: func(api extension.API) error {
			api.RegisterTool(r.definition(parent))
			api.OnBeforeAgentStart(r.mentionHint)
			return nil
		},
	}}
}

func (r *Runner) definition(parent *session.Session) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name:          ToolName,
		Label:         "Agent",
		Description:   r.describe(),
		PromptSnippet: "Delegate a task to a subagent",
		Parameters:    toolschema.Load(schemas, ToolName),
		Execute: func(
			ctx context.Context, callID string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return r.delegate(ctx, parent, callID, raw)
		},
	}
}

// describe is the tool's description: what it does and the roles it runs.
// The roles are read when the session opens.
func (r *Runner) describe() string {
	var b strings.Builder
	b.WriteString("Delegate a task to a subagent: a separate agent session that works with a role's ")
	b.WriteString("instructions and tools, in the same workspace, and returns its final reply. ")
	b.WriteString("The subagent does not see this conversation, so the prompt must hold everything it needs. ")
	b.WriteString("To give a subagent that finished a follow-up task, pass its run id as continueRun: it keeps ")
	b.WriteString("what it read and did, so the prompt only needs what is new.\n\n")
	b.WriteString("Roles:\n")
	listing, err := r.deps.Roles.List()
	if err != nil {
		return b.String() + "(the roles could not be read)\n"
	}
	for _, found := range listing.Roles {
		if !found.Disabled {
			fmt.Fprintf(&b, "- %s (%s; tools: %s): %s\n",
				found.Name, found.EffectiveAccess(), roleTools(found), found.Description)
		}
	}
	b.WriteString("\nPick a role whose tools fit the task: only a role with bash can run commands.\n")
	return b.String()
}

// roleTools lists the role's tools for the Agent tool's description, so the
// parent does not hand a task to a role that lacks the tool it needs.
func roleTools(r role.Role) string {
	if r.Tools == nil {
		return "all of yours"
	}
	return strings.Join(r.Tools, ", ")
}

func (r *Runner) delegate(
	ctx context.Context, parent *session.Session, callID string, raw json.RawMessage,
) (extension.AgentToolResult, error) {
	var in call
	if err := json.Unmarshal(raw, &in); err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("ys delegation: decode params: %w", err)
	}
	in.Agent, in.ContinueRun = strings.TrimSpace(in.Agent), strings.TrimSpace(in.ContinueRun)
	if strings.TrimSpace(in.Prompt) == "" || (in.Agent == "" && in.ContinueRun == "") {
		return extension.AgentToolResult{}, ErrBadCall
	}
	req := parentRequest(parent, in.Agent, in.Prompt)
	req.Background, req.ToolCallID, req.Continue = in.Background, callID, in.ContinueRun
	handle, err := r.Start(req)
	if err != nil {
		return extension.AgentToolResult{}, r.startError(in.Agent, err)
	}
	if in.Background {
		go deliver(parent, handle)
		return startedResult(handle), nil
	}
	return finishedResult(handle, handle.Wait(ctx)), nil
}

// startError explains a refused call; an unknown role lists the known ones.
func (r *Runner) startError(name string, err error) error {
	if !errors.Is(err, role.ErrNotFound) {
		return fmt.Errorf("ys delegation: %w", err)
	}
	listing, listErr := r.deps.Roles.List()
	if listErr != nil {
		return fmt.Errorf("ys delegation: %w", err)
	}
	var names []string
	for _, found := range listing.Roles {
		if !found.Disabled {
			names = append(names, found.Name)
		}
	}
	return fmt.Errorf("ys delegation: no role %q; the roles are %s: %w", name, strings.Join(names, ", "), err)
}

func startedResult(handle *Handle) extension.AgentToolResult {
	start := handle.run.start
	text := fmt.Sprintf("Started the %s subagent in the background (run %s). Its result arrives as a message "+
		"when it ends; do not wait for it or check on it.", start.Role, start.RunID)
	return textResult(text, toolDetails{
		RunID: start.RunID, ChildSessionID: start.ChildSessionID, Role: start.Role, Background: true,
		Status: StatusRunning,
	})
}

func finishedResult(handle *Handle, result Result) extension.AgentToolResult {
	start := handle.run.start
	text := resultText(start.Role, result) + fmt.Sprintf("\n\n(run %s)", start.RunID)
	return textResult(text, toolDetails{
		RunID: start.RunID, ChildSessionID: start.ChildSessionID, Role: start.Role, Background: start.Background,
		Status: result.Status, Cause: result.Cause, Usage: result.Usage,
	})
}

// resultText is a result as the parent's model reads it.
func resultText(roleName string, result Result) string {
	if result.Status == StatusCompleted {
		return result.Text
	}
	how := string(result.Status)
	if result.Cause != "" {
		how += ", " + string(result.Cause)
	}
	return fmt.Sprintf("The %s subagent did not finish (%s): %s", roleName, how, result.Text)
}

func textResult(text string, details toolDetails) extension.AgentToolResult {
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		Details: details,
	}
}
