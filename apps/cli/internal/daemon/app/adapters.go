package app

import (
	"context"

	agentchat "yishan/apps/cli/internal/agent/pi/chat"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory/index"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
)

// workspaceAgentCleanup binds one Pi cleanup handle to its owning service,
// and the Yishan agent's cleanup of the same workspace when it began one.
type workspaceAgentCleanup struct {
	service     *agentchat.Service
	handle      *agentchat.WorkspaceAgentCleanup
	workspaceID string
	native      *nativeagentsvc.Service
}

func (c workspaceAgentCleanup) Abort() {
	c.service.AbortWorkspaceAgentCleanup(c.handle)
	c.finishNative()
}

func (c workspaceAgentCleanup) Commit() {
	c.service.CommitWorkspaceAgentCleanup(c.handle)
	c.finishNative()
}

func (c workspaceAgentCleanup) finishNative() {
	if c.native != nil {
		c.native.FinishWorkspaceCleanup(c.workspaceID)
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
