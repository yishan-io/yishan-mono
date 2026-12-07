package pullrequest

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/toolschema"
	"yishan/apps/cli/internal/rpc"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

const feedbackDescription = "Read what is open on this workspace's pull request for its author. focus " +
	"\"reviews\": the unresolved review threads (file, line, diff, comments) and requested changes; analyse them " +
	"and suggest replies and changes, but do not reply on GitHub, resolve threads or push for them: the user " +
	"decides. focus \"checks\": the failed checks of the head commit with the end of each job's log, to fix and push."

type input struct {
	PullRequest string `json:"pullRequest,omitempty"`
	Focus       string `json:"focus"`
}

// Tools returns pr_feedback acting on origin's workspace.
func Tools(backend Backend, origin Origin) []extension.ToolDefinition {
	return []extension.ToolDefinition{
		define("pr_feedback", "PR Feedback", feedbackDescription,
			"Use pr_feedback to read your pull request's unresolved review comments or failed checks.",
			func(ctx context.Context, in input) (extension.AgentToolResult, error) {
				prompt, err := backend.Feedback(ctx, rpc.WorkspaceReadPullRequestFeedbackParams{
					WorkspaceID: origin.WorkspaceID, Reference: in.PullRequest, Focus: in.Focus,
				})
				if err != nil {
					return extension.AgentToolResult{}, err
				}
				return textResult(prompt), nil
			}),
	}
}

// Guide is how an agent works with the workspace's pull request; the Yishan
// agent gets it as a prompt guideline, `yishan mcp` clients as server
// instructions.
const Guide = "A Yishan workspace is one piece of work on its own branch, with one pull request at a time. " +
	"Commit, push and open the pull request (`gh pr create`) from the branch the workspace is on; do not create " +
	"or switch branches. Yishan follows that pull request in the workspace's PR panel; read its unresolved " +
	"review comments or failed checks with pr_feedback."

func define(
	name, label, description, snippet string, run func(context.Context, input) (extension.AgentToolResult, error),
) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name: name, Label: label, Description: description, PromptSnippet: snippet,
		PromptGuidelines: []string{Guide}, Parameters: toolschema.Load(schemas, name),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			var in input
			if err := json.Unmarshal(raw, &in); err != nil {
				return extension.AgentToolResult{}, fmt.Errorf("decode params: %w", err)
			}
			if strings.TrimSpace(in.Focus) == "" {
				return extension.AgentToolResult{}, fmt.Errorf("focus is required")
			}
			return run(ctx, in)
		},
	}
}

func textResult(text string) extension.AgentToolResult {
	return extension.AgentToolResult{Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}}}
}
