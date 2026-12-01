package pr

import (
	"context"
	"time"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"

	"github.com/rs/zerolog/log"
)

func (t *Tracker) shouldTrackWorkspacePullRequest(ws workspace.Workspace) bool {
	if ws.Kind == workspace.KindFolder {
		return false
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	inspect, err := t.inspectResolver(ctx, ws.Path)
	if err != nil {
		log.Debug().
			Err(err).
			Str("workspaceId", ws.ID).
			Str("path", ws.Path).
			Msg("workspace PR tracking disabled because workspace inspection failed")
		return false
	}
	if !inspect.IsGitRepository {
		log.Debug().
			Str("workspaceId", ws.ID).
			Str("path", ws.Path).
			Msg("workspace PR tracking disabled because workspace is not a git repository")
		return false
	}
	branch := inspect.CurrentBranch
	if branch == "" || branch == "HEAD" {
		log.Debug().
			Str("workspaceId", ws.ID).
			Str("path", ws.Path).
			Str("branch", branch).
			Msg("workspace PR tracking disabled because current branch is unavailable")
		return false
	}
	remoteURL := inspect.RemoteURL
	if remoteURL == "" {
		log.Debug().
			Str("workspaceId", ws.ID).
			Str("path", ws.Path).
			Msg("workspace PR tracking disabled because no git remote is configured")
		return false
	}
	if !github.IsHost(git.RemoteHost(remoteURL)) {
		log.Debug().
			Str("workspaceId", ws.ID).
			Str("path", ws.Path).
			Str("remoteUrl", remoteURL).
			Msg("workspace PR tracking disabled because provider is not supported")
		return false
	}
	return true
}
