package app

import (
	"context"
	"strconv"

	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspacepr "yishan/apps/cli/internal/workspace/pr"
)

// state holds the shared runtime state of the workspace domain and the
// background components that follow it. It registers no RPC methods and
// depends only on stores and infra.
type state struct {
	// Registry holds the workspaces open on this node.
	Registry  *instance.Registry
	PRTracker *workspacepr.Tracker
}

func newState(st stores, in infra, lc *lifecycle) state {
	registry := instance.NewRegistry()
	prTracker := workspacepr.New(workspacepr.TrackerDeps{
		Instances: registry,
		Git:       in.Git,
		GitHub:    in.GitHub,
		PersistPR: func(ctx context.Context, workspaceID string, pr *workspace.PullRequest) error {
			return st.PullRequests.UpsertPR(ctx, workspaceID, pr)
		},
		ResolvePR: func(ctx context.Context, workspaceID string, pr *workspace.PullRequest) error {
			return st.PullRequests.ResolvePR(ctx, workspaceID, pr.NameWithOwner, strconv.Itoa(pr.Number))
		},
		TrackPR: func(ctx context.Context, workspaceID string, entry workspace.TrackedPullRequest) error {
			return st.PullRequests.TrackPR(ctx, workspaceID, entry)
		},
		UntrackPR: func(ctx context.Context, workspaceID string, nameWithOwner string, number int) error {
			return st.PullRequests.UntrackPR(ctx, workspaceID, nameWithOwner, number)
		},
		OnPullRequestUpdated: func(event workspacepr.UpdatedEvent) {
			workspacepr.PublishUpdated(in.Events, event)
		},
		OnTrackedUpdated: func(event workspacepr.TrackedUpdatedEvent) {
			workspacepr.PublishTrackedUpdated(in.Events, event)
		},
		OnStatusChanged: func(event workspacepr.StatusChangedEvent) {
			workspacepr.PublishStatusChanged(in.Events, event)
		},
	})
	lc.OnStop(prTracker.Stop)
	in.Watcher.OnGitChanged(func(event watch.GitChanged) { prTracker.NotifyGitChanged(event.Root) })
	// Watcher and PR tracker cleanup follows instance removal, including replacement.
	registry.SetOnRemoved(func(workspaceID string, path string) {
		in.Watcher.Unwatch(path)
		prTracker.StopTracking(workspaceID)
	})
	return state{Registry: registry, PRTracker: prTracker}
}
