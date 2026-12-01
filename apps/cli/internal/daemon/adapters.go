package daemon

import (
	"context"

	agentchat "yishan/apps/cli/internal/agent/pi/chat"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory/index"
)

// workspaceAgentCleanup binds one Pi cleanup handle to its owning service.
type workspaceAgentCleanup struct {
	service *agentchat.Service
	handle  *agentchat.WorkspaceAgentCleanup
}

func (c workspaceAgentCleanup) Abort()  { c.service.AbortWorkspaceAgentCleanup(c.handle) }
func (c workspaceAgentCleanup) Commit() { c.service.CommitWorkspaceAgentCleanup(c.handle) }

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
