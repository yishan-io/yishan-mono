package hook

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// pullRequestCreatedEvent is the hook event the managed Claude Code hook sends
// after a Bash call whose input mentions `gh pr create` (notify.sh --pr-created).
const pullRequestCreatedEvent = "pullrequestcreated"

// registerTimeout bounds registering one detected pull request.
const registerTimeout = 30 * time.Second

// PullRequestWatcher registers pull requests on workspaces; the workspace
// service is one.
type PullRequestWatcher interface {
	WatchPullRequest(ctx context.Context, req rpc.WorkspaceWatchPullRequestParams) (workspace.TrackedPullRequest, error)
}

// claudeToolUse is the part of Claude Code's PostToolUse input the ingress
// reads.
type claudeToolUse struct {
	SessionID string `json:"session_id"`
	ToolName  string `json:"tool_name"`
	ToolInput struct {
		Command string `json:"command"`
	} `json:"tool_input"`
	ToolResponse struct {
		Stdout string `json:"stdout"`
		Stderr string `json:"stderr"`
	} `json:"tool_response"`
}

func isPullRequestCreatedEvent(payload ingressEvent) bool {
	return strings.EqualFold(strings.TrimSpace(payload.RawEventType), pullRequestCreatedEvent)
}

// handlePullRequestCreated tracks, in the background, the pull requests a
// Bash call opened with `gh pr create`, as the agent's, from its tab and
// session.
func (i *Ingress) handlePullRequestCreated(w http.ResponseWriter, payload ingressEvent) {
	var toolUse claudeToolUse
	workspaceID := strings.TrimSpace(payload.WorkspaceID)
	if workspaceID == "" || json.Unmarshal([]byte(payload.PayloadRaw), &toolUse) != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusAccepted)
	if i.pullRequests == nil || toolUse.ToolName != "Bash" {
		return
	}
	output := toolUse.ToolResponse.Stdout + "\n" + toolUse.ToolResponse.Stderr
	for _, url := range github.CreatedPullRequestURLs(toolUse.ToolInput.Command, output) {
		params := rpc.WorkspaceWatchPullRequestParams{
			WorkspaceID: workspaceID, Reference: url, Source: string(workspace.PullRequestSourceAgent),
			OriginTabID: strings.TrimSpace(payload.TabID), OriginSessionID: toolUse.SessionID,
		}
		i.register(func() { i.watchPullRequest(params) })
	}
}

func (i *Ingress) watchPullRequest(params rpc.WorkspaceWatchPullRequestParams) {
	ctx, cancel := context.WithTimeout(context.Background(), registerTimeout)
	defer cancel()
	if _, err := i.pullRequests.WatchPullRequest(ctx, params); err != nil {
		log.Warn().Err(err).Str("url", params.Reference).Msg("failed to track a pull request Claude Code opened")
	}
}
