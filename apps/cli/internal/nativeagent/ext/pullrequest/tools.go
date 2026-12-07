package pullrequest

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/toolschema"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

const watchDescription = "Track a GitHub pull request in this workspace: Yishan follows its checks, reviews and " +
	"state and shows it in the workspace's PR panel until it is merged or closed. Pull " +
	"requests you open with `gh pr create` are tracked automatically; call pr_watch for one opened another way, " +
	"or one the user asks you to follow."

const feedbackDescription = "Read what is open on a GitHub pull request for its author. focus \"reviews\": the " +
	"unresolved review threads (file, line, diff, comments) and requested changes; analyse them and suggest " +
	"replies and changes, but do not reply on GitHub, resolve threads or push for them: the user decides. " +
	"focus \"checks\": the failed checks of the head commit with the end of each job's log, to fix and push."

type input struct {
	PullRequest string `json:"pullRequest"`
	Focus       string `json:"focus,omitempty"`
}

// Tools returns pr_watch, pr_unwatch and pr_feedback acting on origin's workspace.
func Tools(backend Backend, origin Origin) []extension.ToolDefinition {
	return []extension.ToolDefinition{
		define("pr_watch", "PR Watch", watchDescription,
			"Use pr_watch to track a pull request you opened without `gh pr create`.",
			func(ctx context.Context, in input) (extension.AgentToolResult, error) {
				tracked, err := backend.Watch(ctx, rpc.WorkspaceWatchPullRequestParams{
					WorkspaceID: origin.WorkspaceID, Reference: in.PullRequest,
					Source: string(workspace.PullRequestSourceAgent), OriginTabID: origin.TabID,
					OriginSessionID: origin.SessionID,
				})
				if err != nil {
					return extension.AgentToolResult{}, err
				}
				return textResult("Tracking " + describe(tracked.PullRequest)), nil
			}),
		define("pr_unwatch", "PR Unwatch", "Stop tracking a pull request in this workspace.",
			"Use pr_unwatch when the user no longer wants a tracked pull request followed.",
			func(ctx context.Context, in input) (extension.AgentToolResult, error) {
				pr, err := backend.Unwatch(ctx, rpc.WorkspaceUnwatchPullRequestParams{
					WorkspaceID: origin.WorkspaceID, Reference: in.PullRequest,
				})
				if err != nil {
					return extension.AgentToolResult{}, err
				}
				return textResult("Stopped tracking " + describe(pr)), nil
			}),
		define("pr_feedback", "PR Feedback", feedbackDescription,
			"Use pr_feedback to read a pull request's unresolved review comments or failed checks.",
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

// Guide is the one rule an agent needs about tracking pull requests; the
// Yishan agent gets it as a prompt guideline, `yishan mcp` clients as server
// instructions.
const Guide = "Pull requests you open with `gh pr create` appear in the workspace's PR panel automatically; " +
	"call pr_watch only for a pull request opened another way (the GitHub API, the web) or one the user asks " +
	"you to follow."

func define(
	name, label, description, snippet string, run func(context.Context, input) (extension.AgentToolResult, error),
) extension.ToolDefinition {
	var guidelines []string
	if name == "pr_watch" {
		guidelines = []string{Guide}
	}
	return extension.ToolDefinition{
		Name: name, Label: label, Description: description, PromptSnippet: snippet,
		PromptGuidelines: guidelines, Parameters: toolschema.Load(schemas, name),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			var in input
			if err := json.Unmarshal(raw, &in); err != nil {
				return extension.AgentToolResult{}, fmt.Errorf("decode params: %w", err)
			}
			if strings.TrimSpace(in.PullRequest) == "" {
				return extension.AgentToolResult{}, fmt.Errorf("pullRequest is required")
			}
			return run(ctx, in)
		},
	}
}

func describe(pr workspace.PullRequest) string {
	text := pr.NameWithOwner + "#" + strconv.Itoa(pr.Number)
	if pr.Status != "" {
		text += " (" + pr.Status + ")"
	}
	if pr.Title != "" {
		text += ": " + pr.Title
	}
	if pr.URL != "" {
		text += "\n" + pr.URL
	}
	return text
}

func textResult(text string) extension.AgentToolResult {
	return extension.AgentToolResult{Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}}}
}
