package app

import (
	"context"
	"net/http"

	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/pushnotify"
	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/workspace"
)

const pushNotificationsPath = "/me/push-notifications"

// startPushNotifier sends the signed-in user's phones a push when a run
// waits for input, finishes or fails, while remote access is on and the
// user is away from the computer. Without an account session it does nothing.
func startPushNotifier(cfg Config, in infra, svc *services, relayClient *relay.Client, lc *lifecycle) {
	if cfg.Session == nil || svc.Projects == nil {
		return
	}
	session := cfg.Session
	notifier := pushnotify.New(pushnotify.Deps{
		Events: in.Events,
		NodeID: cfg.NodeID,
		Enabled: func() bool {
			status := relayClient.Status().Snapshot()
			return status.Enabled && status.RemoteAccess && session.APIConfigured()
		},
		Idle:            pushnotify.SystemIdle,
		Names:           workspaceNames(svc.Projects),
		TerminalSession: in.Terminals.SessionIDForTab,
		Send: func(ctx context.Context, notification pushnotify.Notification) error {
			var sent struct{}
			return session.APIClient().DoDecode(ctx, http.MethodPost, pushNotificationsPath, notification, &sent)
		},
	})
	ctx, cancel := context.WithCancel(context.Background())
	lc.OnStart("push notifications", func() error {
		notifier.Start(ctx)
		return nil
	})
	lc.OnStop(cancel)
}

// workspaceNames names a workspace as the phone's list does: a primary
// workspace by its branch, others by their name; with the project's name.
func workspaceNames(projects *project.Service) func(context.Context, string) (string, string, bool) {
	return func(ctx context.Context, workspaceID string) (string, string, bool) {
		list, err := projects.ListWithWorkspaces(ctx)
		if err != nil {
			return "", "", false
		}
		for _, withWorkspaces := range list {
			for _, record := range withWorkspaces.Workspaces {
				if record.ID == workspaceID {
					return workspaceLabel(record), withWorkspaces.Name, true
				}
			}
		}
		return "", "", false
	}
}

func workspaceLabel(record workspace.Record) string {
	if record.Kind == workspace.KindPrimary && record.Branch != nil && *record.Branch != "" {
		return *record.Branch
	}
	return record.Name
}
