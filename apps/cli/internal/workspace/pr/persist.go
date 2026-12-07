package pr

import (
	"yishan/apps/cli/internal/workspace"

	"github.com/rs/zerolog/log"
)

// Persistence hooks. The tracker never writes storage itself: the composition
// root wires persistPR/resolvePR to the SQLite-backed store. The hooks run
// before the update is published (recordPullRequest), bounded by jobContext.

// persistPullRequest writes a PR snapshot to local SQLite.
// Failures are logged and do not affect live state.
func (t *Tracker) persistPullRequest(workspaceID string, pullRequest *workspace.PullRequest) {
	if t.persistPR == nil {
		return
	}
	ctx, cancel := t.jobContext()
	defer cancel()
	if err := t.persistPR(ctx, workspaceID, pullRequest); err != nil {
		log.Warn().Err(err).Str("workspaceId", workspaceID).Msg("pr persist: failed to upsert locally")
	}
}

// resolvePullRequest clears a PR snapshot from local SQLite (called when a PR
// is no longer tracked). Failures are logged only.
func (t *Tracker) resolvePullRequest(workspaceID string, pullRequest *workspace.PullRequest) {
	if t.resolvePR == nil {
		return
	}
	ctx, cancel := t.jobContext()
	defer cancel()
	if err := t.resolvePR(ctx, workspaceID, pullRequest); err != nil {
		log.Warn().Err(err).Str("workspaceId", workspaceID).Msg("pr persist: failed to resolve locally")
	}
}
