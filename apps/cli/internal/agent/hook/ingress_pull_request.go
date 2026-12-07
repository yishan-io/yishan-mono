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
)

// pullRequestCreatedEvent is the hook event the managed Claude Code hook sends
// after a Bash call whose input mentions `gh pr create` (notify.sh --pr-created).
const pullRequestCreatedEvent = "pullrequestcreated"

// registerTimeout bounds registering one detected pull request.
const registerTimeout = 30 * time.Second

// PullRequestWatcher hears of the pull requests agents open in workspaces;
// the workspace service is one.
type PullRequestWatcher interface {
	PullRequestOpened(ctx context.Context, req rpc.WorkspacePullRequestOpenedParams) (struct{}, error)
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

// handlePullRequestCreated reports, in the background, the pull requests a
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
		params := rpc.WorkspacePullRequestOpenedParams{
			WorkspaceID: workspaceID, URL: url,
			OriginTabID: strings.TrimSpace(payload.TabID), OriginSessionID: toolUse.SessionID,
		}
		i.register(func() { i.pullRequestOpened(params) })
	}
}

func (i *Ingress) pullRequestOpened(params rpc.WorkspacePullRequestOpenedParams) {
	ctx, cancel := context.WithTimeout(context.Background(), registerTimeout)
	defer cancel()
	if _, err := i.pullRequests.PullRequestOpened(ctx, params); err != nil {
		log.Warn().Err(err).Str("url", params.URL).Msg("failed to record a pull request Claude Code opened")
	}
}
