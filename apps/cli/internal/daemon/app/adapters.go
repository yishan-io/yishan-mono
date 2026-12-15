package app

import (
	"context"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/points"
	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory/index"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
)

// workspaceAgentCleanup is the Yishan agent's cleanup of one closing
// workspace: whether the close commits or aborts, the workspace takes new
// sessions again once it finishes.
type workspaceAgentCleanup struct {
	workspaceID   string
	native        *nativeagentsvc.Service
	sideQuestions *sidequestion.Service
	points        *points.Service
}

// Abort ends a cleanup that did not remove the worktree.
func (c workspaceAgentCleanup) Abort() { c.native.FinishWorkspaceCleanup(c.workspaceID) }

// Commit also drops the side questions and points of the workspace's chats: the chats
// cannot be opened again without the worktree.
func (c workspaceAgentCleanup) Commit() {
	c.native.FinishWorkspaceCleanup(c.workspaceID)
	if err := c.sideQuestions.DeleteWorkspace(context.Background(), c.workspaceID); err != nil {
		log.Warn().Err(err).Str("workspaceId", c.workspaceID).Msg("delete side questions of a closed workspace")
	}
	if err := c.points.DeleteWorkspace(context.Background(), c.workspaceID); err != nil {
		log.Warn().Err(err).Str("workspaceId", c.workspaceID).Msg("delete points of a closed workspace")
	}
}

// taskContextSource maps Local Task directories to memory index references.
type taskContextSource struct{ tasks *localtask.Service }

func (s taskContextSource) ListTaskContexts(ctx context.Context) ([]index.TaskContextRef, error) {
	roots, err := s.tasks.ListContextRoots(ctx)
	if err != nil {
		return nil, err
	}
	refs := make([]index.TaskContextRef, 0, len(roots))
	for _, root := range roots {
		refs = append(refs, index.TaskContextRef{
			Directory: root.Directory, TaskID: root.TaskID, TaskTitle: root.TaskTitle, ProjectID: root.ProjectID,
		})
	}
	return refs, nil
}
