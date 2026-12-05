package app

import (
	"context"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory/index"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
)

// workspaceAgentCleanup is the Yishan agent's cleanup of one closing
// workspace: whether the close commits or aborts, the workspace takes new
// sessions again once it finishes.
type workspaceAgentCleanup struct {
	workspaceID string
	native      *nativeagentsvc.Service
}

func (c workspaceAgentCleanup) Abort()  { c.native.FinishWorkspaceCleanup(c.workspaceID) }
func (c workspaceAgentCleanup) Commit() { c.native.FinishWorkspaceCleanup(c.workspaceID) }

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
