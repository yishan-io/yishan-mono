package claudestream

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// askUserQuestionTool is Claude Code's own question tool, which arrives as a
// can_use_tool with requires_user_interaction.
const askUserQuestionTool = "AskUserQuestion"

// The permission question's options; see permissionQuestion.
const (
	optionAllow       = "Allow"
	optionAlwaysAllow = "Always allow"
	optionDeny        = "Deny"
)

const (
	// noPortMessage denies a tool when the session has no one to ask.
	noPortMessage = "Yishan cannot ask for tool permissions in this session, so this action was denied."
	// deniedMessage tells Claude the user said no.
	deniedMessage = "The user denied this action."
	// dismissedMessage tells Claude the user closed the question unanswered.
	dismissedMessage = "The user dismissed the request without answering."
	// interruptedMessage answers an ask that an interrupt or stop released.
	interruptedMessage = "The request was interrupted."
	// maxInputPreview bounds the tool input shown with a permission question.
	maxInputPreview = 2000
)

// errWithdrawn is the cause of an ask the CLI withdrew with
// control_cancel_request: it waits for no answer.
var errWithdrawn = errors.New("claude withdrew the request")

// canUseTool is a can_use_tool control request.
type canUseTool struct {
	ToolName                string          `json:"tool_name"`
	DisplayName             string          `json:"display_name"`
	Input                   json.RawMessage `json:"input"`
	Description             string          `json:"description"`
	ToolUseID               string          `json:"tool_use_id"`
	PermissionSuggestions   json.RawMessage `json:"permission_suggestions"`
	BlockedPath             string          `json:"blocked_path"`
	SuppressAlwaysAllowRule bool            `json:"suppress_always_allow_rule"`
	RequiresUserInteraction bool            `json:"requires_user_interaction"`
}

// isQuestion says the request is AskUserQuestion, answered with the user's
// choices rather than approved.
func (r canUseTool) isQuestion() bool {
	return r.RequiresUserInteraction && r.ToolName == askUserQuestionTool
}

// canAlwaysAllow says the request offers rules to remember the approval.
func (r canUseTool) canAlwaysAllow() bool {
	if r.SuppressAlwaysAllowRule {
		return false
	}
	var suggestions []json.RawMessage
	return json.Unmarshal(r.PermissionSuggestions, &suggestions) == nil && len(suggestions) > 0
}

// answerToolUse asks the user about a can_use_tool request and returns the
// control response. It returns nil when the CLI withdrew the request.
func answerToolUse(ctx context.Context, port ui.Port, req canUseTool) map[string]any {
	if port == nil {
		return denial(noPortMessage)
	}
	if req.isQuestion() {
		return answerQuestions(ctx, port, req)
	}
	answer, err := ui.AskOne(ctx, port, permissionQuestion(req))
	if err != nil {
		return released(ctx)
	}
	return permissionReply(req, answer)
}

// released answers an ask that ended without the user: nothing when the CLI
// withdrew it, a denial otherwise.
func released(ctx context.Context) map[string]any {
	if errors.Is(context.Cause(ctx), errWithdrawn) {
		return nil
	}
	return denial(interruptedMessage)
}

// permissionQuestion asks to approve one tool call: Allow, Always allow when
// Claude suggests rules to remember, or Deny. A typed answer denies the call
// and tells Claude what to do instead.
func permissionQuestion(req canUseTool) ui.Question {
	name := req.DisplayName
	if name == "" {
		name = req.ToolName
	}
	options := []ui.Option{{Title: optionAllow, Description: "Allow this call once"}}
	if req.canAlwaysAllow() {
		options = append(options, ui.Option{Title: optionAlwaysAllow, Description: suggestionSummary(req)})
	}
	options = append(options, ui.Option{Title: optionDeny, Description: "Do not run it"})
	return ui.Question{
		Kind: ui.KindChoice, Text: "Allow Claude to use " + name + "?", Context: permissionContext(req),
		Options: options, AllowFreeform: true, Placeholder: "Or tell Claude what to do instead",
	}
}

// permissionReply maps the user's answer to the control response.
func permissionReply(req canUseTool, answer ui.Answer) map[string]any {
	if answer.Cancelled {
		return denial(dismissedMessage)
	}
	if text := strings.TrimSpace(answer.Text); text != "" && len(answer.Selections) == 0 {
		return denial(deniedMessage + " The user said: " + text)
	}
	choice := ""
	if len(answer.Selections) > 0 {
		choice = answer.Selections[0]
	}
	switch choice {
	case optionAllow:
		return allowance(req.Input, nil)
	case optionAlwaysAllow:
		if req.canAlwaysAllow() {
			return allowance(req.Input, req.PermissionSuggestions)
		}
		return allowance(req.Input, nil)
	default:
		return denial(deniedMessage)
	}
}

func allowance(input json.RawMessage, permissions json.RawMessage) map[string]any {
	if len(input) == 0 {
		input = json.RawMessage("{}")
	}
	reply := map[string]any{"behavior": "allow", "updatedInput": input}
	if len(permissions) > 0 {
		reply["updatedPermissions"] = permissions
	}
	return reply
}

func denial(message string) map[string]any {
	return map[string]any{"behavior": "deny", "message": message}
}

// permissionContext shows what the call does: Claude's description, the
// input that matters most, and the path that needs permission.
func permissionContext(req canUseTool) string {
	parts := make([]string, 0, 3)
	if description := strings.TrimSpace(req.Description); description != "" {
		parts = append(parts, description)
	}
	if preview := inputPreview(req.Input); preview != "" {
		parts = append(parts, preview)
	}
	if req.BlockedPath != "" {
		parts = append(parts, "Path: "+req.BlockedPath)
	}
	return strings.Join(parts, "\n\n")
}

// previewKeys are the input fields that say what a tool call does, in the
// order they are looked for.
var previewKeys = []string{"command", "plan", "file_path", "notebook_path", "path", "url", "pattern", "query"}

// inputPreview returns the input's telling field, else the input as JSON.
func inputPreview(input json.RawMessage) string {
	var fields map[string]any
	if json.Unmarshal(input, &fields) != nil || len(fields) == 0 {
		return ""
	}
	for _, key := range previewKeys {
		if value, ok := fields[key].(string); ok && strings.TrimSpace(value) != "" {
			return truncate(value, maxInputPreview)
		}
	}
	compact, err := json.Marshal(fields)
	if err != nil {
		return ""
	}
	return truncate(string(compact), maxInputPreview)
}

// suggestionSummary describes what "Always allow" remembers.
func suggestionSummary(req canUseTool) string {
	var suggestions []struct {
		Type  string `json:"type"`
		Rules []struct {
			ToolName    string `json:"toolName"`
			RuleContent string `json:"ruleContent"`
		} `json:"rules"`
		Directories []string `json:"directories"`
		Mode        string   `json:"mode"`
		Destination string   `json:"destination"`
	}
	_ = json.Unmarshal(req.PermissionSuggestions, &suggestions)
	parts := make([]string, 0, len(suggestions))
	for _, suggestion := range suggestions {
		var what []string
		for _, rule := range suggestion.Rules {
			what = append(what, ruleText(rule.ToolName, rule.RuleContent))
		}
		what = append(what, suggestion.Directories...)
		if suggestion.Mode != "" {
			what = append(what, "mode "+suggestion.Mode)
		}
		if len(what) > 0 {
			parts = append(parts, strings.Join(what, ", ")+destinationText(suggestion.Destination))
		}
	}
	if len(parts) == 0 {
		return "Do not ask again"
	}
	return "Do not ask again: " + strings.Join(parts, "; ")
}

func ruleText(tool, content string) string {
	if content == "" {
		return tool
	}
	return fmt.Sprintf("%s(%s)", tool, content)
}

// destinationText names where Claude Code keeps a remembered rule.
func destinationText(destination string) string {
	switch destination {
	case "session":
		return " (this session)"
	case "localSettings":
		return " (this project, just you)"
	case "projectSettings":
		return " (this project, shared)"
	case "userSettings":
		return " (all projects)"
	default:
		return ""
	}
}

func truncate(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	cut := limit
	for cut > 0 && !utf8.RuneStart(text[cut]) {
		cut--
	}
	return text[:cut] + "…"
}
