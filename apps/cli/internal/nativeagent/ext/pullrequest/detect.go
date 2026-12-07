package pullrequest

import (
	"context"
	"strings"
	"time"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// registerTimeout bounds registering one detected pull request, which reads
// it from GitHub.
const registerTimeout = 30 * time.Second

// detector tracks the pull requests a session opens with `gh pr create`.
type detector struct {
	backend Backend
	origin  Origin
	// register runs a registration; tests run it inline.
	register func(func())
}

// onToolResult registers, in the background, the pull requests a bash call
// created. It leaves the result unchanged.
func (d detector) onToolResult(_ context.Context, event extension.ToolResultEvent) (
	extension.ToolResultEventResult, error,
) {
	input, content, ok := bashResult(event)
	if !ok {
		return extension.ToolResultEventResult{}, nil
	}
	command, _ := input["command"].(string)
	for _, url := range github.CreatedPullRequestURLs(command, resultText(content)) {
		d.register(func() { d.watch(url) })
	}
	return extension.ToolResultEventResult{}, nil
}

// bashResult returns the input and content of a bash call that succeeded. A
// session reports its tool results as CustomToolResultEvent, whatever the
// tool, so the tool name decides; BashToolResultEvent is accepted too.
func bashResult(event extension.ToolResultEvent) (map[string]any, []any, bool) {
	switch typed := event.(type) {
	case extension.BashToolResultEvent:
		return typed.Input, typed.Content, !typed.IsError
	case extension.CustomToolResultEvent:
		return typed.Input, typed.Content, typed.ToolName == "bash" && !typed.IsError
	default:
		return nil, nil, false
	}
}

func (d detector) watch(url string) {
	ctx, cancel := context.WithTimeout(context.Background(), registerTimeout)
	defer cancel()
	_, err := d.backend.Watch(ctx, rpc.WorkspaceWatchPullRequestParams{
		WorkspaceID: d.origin.WorkspaceID, Reference: url, Source: string(workspace.PullRequestSourceAgent),
		OriginTabID: d.origin.TabID, OriginSessionID: d.origin.SessionID,
	})
	if err != nil {
		log.Warn().Err(err).Str("url", url).Msg("failed to track a pull request the agent opened")
	}
}

// resultText joins a tool result's text blocks.
func resultText(content []any) string {
	parts := make([]string, 0, len(content))
	for _, block := range content {
		switch text := block.(type) {
		case ai.TextContent:
			parts = append(parts, text.Text)
		case *ai.TextContent:
			parts = append(parts, text.Text)
		case map[string]any:
			if value, ok := text["text"].(string); ok {
				parts = append(parts, value)
			}
		}
	}
	return strings.Join(parts, "\n")
}
