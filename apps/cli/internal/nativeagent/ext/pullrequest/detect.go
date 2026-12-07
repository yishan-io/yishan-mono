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
	bash, ok := event.(extension.BashToolResultEvent)
	if !ok || bash.IsError {
		return extension.ToolResultEventResult{}, nil
	}
	command, _ := bash.Input["command"].(string)
	for _, url := range github.CreatedPullRequestURLs(command, resultText(bash.Content)) {
		d.register(func() { d.watch(url) })
	}
	return extension.ToolResultEventResult{}, nil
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
