package app

import (
	"context"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/automation/sources/forwarded"
	githubsource "yishan/apps/cli/internal/automation/sources/github"
	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/rpc/relay/protocol"
)

// repoProviderGitHub is the provider of a project whose remote is on
// github.com.
const repoProviderGitHub = "github"

// newHookSecrets asks the relay for the URLs and secrets of webhooks over
// HTTP, apart from the relay client, which is built later.
func newHookSecrets(cfg Config) *relay.HookSecrets {
	return relay.NewHookSecrets(relay.HookSecretsConfig{
		Session: relayTokens(cfg), NodeID: cfg.NodeID, Enabled: cfg.RelayEnabled, URL: cfg.RelayURL,
		StaticToken: cfg.RelayToken,
	})
}

func newWebhooks(secrets *relay.HookSecrets, st stores, hub *eventhub.Hub) *webhook.Service {
	return webhook.NewService(webhook.Deps{
		Store: st.Webhooks, Issue: secrets.Issue, Ingest: hub.Ingest, Recent: st.Hub.RecentEvents,
	})
}

func newGitHubSource(
	secrets *relay.HookSecrets, in infra, st stores, projects *project.Service, hub *eventhub.Hub,
) *githubsource.Service {
	return githubsource.NewService(githubsource.Deps{
		Store: st.GitHubHooks, Client: in.GitHub, Events: st.Hub, Issue: secrets.Issue, Ingest: hub.Ingest,
		Projects: gitHubProjects(projects), OriginRules: originRules(st),
	})
}

// gitHubProjects lists the projects whose repository is on GitHub.
func gitHubProjects(projects *project.Service) func(context.Context) ([]githubsource.Project, error) {
	return func(ctx context.Context) ([]githubsource.Project, error) {
		all, err := projects.List(ctx)
		if err != nil {
			return nil, fmt.Errorf("list projects: %w", err)
		}
		found := make([]githubsource.Project, 0, len(all))
		for _, project := range all {
			if repo := gitHubRepoOf(project); repo != "" {
				found = append(found, githubsource.Project{ID: project.ID, Repo: repo})
			}
		}
		return found, nil
	}
}

// gitHubRepoOf is the "owner/name" of a project on GitHub in lower case, or "".
func gitHubRepoOf(project project.Project) string {
	if project.RepoProvider == nil || *project.RepoProvider != repoProviderGitHub || project.RepoKey == nil {
		return ""
	}
	return strings.ToLower(*project.RepoKey)
}

// originRules finds the rules whose own runs led to a GitHub event: those that
// created a workspace on the event's branch, or one its pull request was
// recorded for (a comment on a pull request does not name the branch).
func originRules(st stores) func(context.Context, githubsource.Origin) ([]string, error) {
	return func(ctx context.Context, origin githubsource.Origin) ([]string, error) {
		workspaceIDs := []string{}
		if origin.Branch != "" {
			for _, projectID := range origin.ProjectIDs {
				records, err := st.Workspaces.ListByProject(ctx, projectID)
				if err != nil {
					return nil, err
				}
				for _, record := range records {
					if record.Branch != nil && *record.Branch == origin.Branch {
						workspaceIDs = append(workspaceIDs, record.ID)
					}
				}
			}
		}
		if origin.PullRequest != 0 {
			tracked, err := st.PullRequests.WorkspacesOfPR(ctx, origin.Repo, origin.PullRequest)
			if err != nil {
				return nil, err
			}
			workspaceIDs = append(workspaceIDs, tracked...)
		}
		return st.Hub.RulesOfWorkspaces(ctx, workspaceIDs)
	}
}

// relayTokens is the session as the relay's token source, or nil without one
// (a nil session must not become a non-nil interface).
func relayTokens(cfg Config) relay.TokenSource {
	if cfg.Session == nil {
		return nil
	}
	return cfg.Session
}

// receiveHookEvents hands the webhook events of the relay to their source.
func receiveHookEvents(webhooks *webhook.Service, gitHub *githubsource.Service) relay.EventHandler {
	receivers := map[protocol.HookSource]func(
		context.Context, forwarded.Request,
	) (forwarded.Status, string, error){
		protocol.HookSourceWebhook: webhooks.Receive,
		protocol.HookSourceGitHub:  gitHub.Receive,
	}
	return func(ctx context.Context, event relay.HookEvent) (protocol.EventAckStatus, string, error) {
		receive, ok := receivers[event.Source]
		if !ok {
			return protocol.EventRejected, "unsupported source " + string(event.Source), nil
		}
		status, reason, err := receive(ctx, forwarded.Request{
			ID: event.ID, HookID: event.HookID, ReceivedAt: event.ReceivedAt, Headers: event.Headers, Body: event.Body,
		})
		if err != nil {
			return "", "", err
		}
		return ackStatuses[status], reason, nil
	}
}

var ackStatuses = map[forwarded.Status]protocol.EventAckStatus{
	forwarded.Accepted:  protocol.EventAccepted,
	forwarded.Duplicate: protocol.EventDuplicate,
	forwarded.Rejected:  protocol.EventRejected,
}
