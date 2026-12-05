// Package ask is the Yishan agent's native ask_user tool: the model asks the
// user a question and waits for the answer. Its input and its result details
// match pi-ask, so the desktop's ask_user card renders both alike.
package ask

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/ext/toolschema"
	"yishan/apps/cli/internal/nativeagent/ui"
)

// ToolName is the tool's name, shared with pi-ask; its input schema is pi-ask's too.
const ToolName = "ask_user"

// schemas holds ask_user's input schema.
//
//go:embed schemas/*.json
var schemas embed.FS

// ErrEmptyQuestion is returned for a call without a question.
var ErrEmptyQuestion = errors.New("ask_user: question is required")

// Extension registers ask_user, delivering questions through port.
func Extension(port ui.Port) extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "ys-ask",
		Hidden: true,
		Factory: func(api extension.API) error {
			api.RegisterTool(definition(port))
			return nil
		},
	}
}

func definition(port ui.Port) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name:          ToolName,
		Label:         "Ask User",
		Description:   "Ask the user to choose one or more options or provide a custom typed answer.",
		PromptSnippet: "Use ask_user when the agent needs an explicit user decision before proceeding.",
		PromptGuidelines: []string{
			"Use ask_user when the next step depends on a user decision and available context is sufficient " +
				"to present a focused question.",
			"When using ask_user, include concise context and a small set of concrete options whenever possible.",
			"Do not use ask_user when the user has already given a clear decision or preference.",
		},
		Parameters:    toolschema.Load(schemas, ToolName),
		ExecutionMode: string(agent.ToolModeSequential),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return execute(ctx, port, raw)
		},
	}
}

func execute(ctx context.Context, port ui.Port, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := parseParams(raw)
	if err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("ask_user: decode params: %w", err)
	}
	if in.Question == "" {
		return extension.AgentToolResult{}, ErrEmptyQuestion
	}
	answer, err := port.Ask(ctx, in.question())
	if err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("ask_user: %w", err)
	}
	return resultFor(in, toResponse(in, answer)), nil
}

// response is pi-ask's AskResponse: {kind: "selection", selections} or
// {kind: "freeform", text}.
type response struct {
	Kind       string   `json:"kind"`
	Selections []string `json:"selections,omitempty"`
	Text       string   `json:"text,omitempty"`
}

// toResponse keeps only answers the question allows: known option titles
// (one unless AllowMultiple), and free text only when it is allowed. Anything
// else counts as a dismissed question.
func toResponse(in params, answer ui.Answer) *response {
	if answer.Cancelled {
		return nil
	}
	var selections []string
	for _, title := range answer.Selections {
		known := slices.ContainsFunc(in.Options, func(o ui.Option) bool { return o.Title == title })
		if known && !slices.Contains(selections, title) {
			selections = append(selections, title)
		}
	}
	if len(selections) > 1 && !in.AllowMultiple {
		selections = selections[:1]
	}
	if len(selections) > 0 {
		return &response{Kind: "selection", Selections: selections}
	}
	text := strings.TrimSpace(answer.Text)
	if text != "" && (len(in.Options) == 0 || in.AllowFreeform) {
		return &response{Kind: "freeform", Text: text}
	}
	return nil
}

// details is pi-ask's AskResultDetails, which the desktop card reads.
type details struct {
	Question  string      `json:"question"`
	Context   string      `json:"context,omitempty"`
	Options   []optionDTO `json:"options"`
	Response  *response   `json:"response"`
	Cancelled bool        `json:"cancelled"`
}

type optionDTO struct {
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
}

func resultFor(in params, answer *response) extension.AgentToolResult {
	options := make([]optionDTO, 0, len(in.Options))
	for _, option := range in.Options {
		options = append(options, optionDTO{Title: option.Title, Description: option.Description})
	}
	text := "ask_user cancelled"
	switch {
	case answer == nil:
	case answer.Kind == "freeform":
		text = "User answered: " + answer.Text
	default:
		text = "User answered: " + strings.Join(answer.Selections, ", ")
	}
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		Details: details{
			Question:  in.Question,
			Context:   in.Context,
			Options:   options,
			Response:  answer,
			Cancelled: answer == nil,
		},
	}
}

// Definitions lists the tools the extension registers, as a settings page
// shows them; they are not for running.
func Definitions() []extension.ToolDefinition { return []extension.ToolDefinition{definition(nil)} }
