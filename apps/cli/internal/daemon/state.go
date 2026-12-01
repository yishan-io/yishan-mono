package daemon

import (
	"context"
	"strconv"

	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspacepr "yishan/apps/cli/internal/workspace/pr"
	workspacesvc "yishan/apps/cli/internal/workspace/service"
)

// state holds the shared runtime state of the workspace domain and the
// background components that follow it. It registers no RPC methods and
// depends only on stores and infra.
type state struct {
	// Registry holds the workspaces open on this node.
	Registry  *instance.Registry
	Watchers  *watch.Manager
	PRTracker *workspacepr.Tracker
}

func newState(st stores, in infra, lc *lifecycle) state {
	registry := instance.NewRegistry()
	prTracker := workspacepr.New(workspacepr.TrackerDeps{
		Instances: registry,
		Gits:      in.Git,
		PersistPR: func(ctx context.Context, workspaceID string, pr *workspace.PullRequest) error {
			ws, _ := registry.Get(workspaceID)
			return st.PullRequests.UpsertPR(ctx, workspaceID, ws.OrgID, pr)
		},
		ResolvePR: func(ctx context.Context, workspaceID string, prNumber int) error {
			return st.PullRequests.ResolvePR(ctx, workspaceID, strconv.Itoa(prNumber))
		},
		OnPullRequestUpdated: func(event workspacepr.UpdatedEvent) {
			workspacepr.PublishUpdated(in.Events, event)
		},
	})
	lc.OnStop(prTracker.Stop)
	watchers := watch.New(watch.Config{
		Sink: workspacesvc.NewWatchEventSink(in.Events), OnGitChanged: prTracker.RefreshByPath,
		Git: in.Git, LinkName: workspace.ContextLinkName,
	})
	// Watcher and PR tracker cleanup follows instance removal, including replacement.
	registry.SetOnRemoved(func(workspaceID string, path string) {
		watchers.Unwatch(path)
		prTracker.StopTracking(workspaceID)
	})
	return state{Registry: registry, Watchers: watchers, PRTracker: prTracker}
}
