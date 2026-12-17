package app

import (
	"database/sql"

	sidequestionstore "yishan/apps/cli/internal/agent/sidequestion/store"
	analyticsstore "yishan/apps/cli/internal/analytics/store"
	githubhookstore "yishan/apps/cli/internal/automation/sources/github/store"
	webhookstore "yishan/apps/cli/internal/automation/sources/webhook/store"
	eventhubstore "yishan/apps/cli/internal/eventhub/store"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/memory/usagelog"
	credentialstore "yishan/apps/cli/internal/nativeagent/store"
	preferencestore "yishan/apps/cli/internal/preferences/store"
	projectstore "yishan/apps/cli/internal/project/store"
	sandboxstore "yishan/apps/cli/internal/sandbox/store"
	tokenusagestore "yishan/apps/cli/internal/tokenusage/store"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

// stores holds the account's SQLite persistence adapters. Each one is built once
// here and shared by every service that needs it.
type stores struct {
	Workspaces   *workspacestore.Workspaces
	PullRequests *workspacestore.PullRequests
	Cleanups     *workspacestore.Cleanups
	Projects     *projectstore.Projects
	Preferences  *preferencestore.Preferences
	Tasks        *localtaskstore.Tasks
	// Hub persists the event hub: rules (automations), events and runs.
	Hub *eventhubstore.Hub
	// Webhooks persists the webhooks of this node and their secrets.
	Webhooks *webhookstore.Webhooks
	// GitHubHooks persists the webhooks installed on GitHub, their secrets and
	// the sender allowlist.
	GitHubHooks *githubhookstore.Hooks
	TokenUsage  *tokenusagestore.Usage
	Analytics   *analyticsstore.Analytics
	// AgentCredentials holds the Yishan agent's sealed provider credentials.
	AgentCredentials *credentialstore.Credentials
	// SideQuestions holds the questions asked beside agent chats.
	SideQuestions *sidequestionstore.SideQuestions
	// SandboxWrites holds the writes the agent sandbox recorded.
	SandboxWrites *sandboxstore.Writes
	// SandboxDomains holds the domains agents reached or were refused.
	SandboxDomains *sandboxstore.Domains
	// MemoryUsage logs what memory each session start injected and each
	// memory tool call.
	MemoryUsage *usagelog.Store
}

// newStores builds the stores over the account database.
func newStores(database *sql.DB) stores {
	return stores{
		Workspaces:       workspacestore.NewWorkspaces(database),
		PullRequests:     workspacestore.NewPullRequests(database),
		Cleanups:         workspacestore.NewCleanups(database),
		Projects:         projectstore.NewProjects(database),
		Preferences:      preferencestore.NewPreferences(database),
		Tasks:            localtaskstore.NewTasks(database),
		Hub:              eventhubstore.NewHub(database),
		GitHubHooks:      githubhookstore.NewHooks(database),
		Webhooks:         webhookstore.NewWebhooks(database),
		TokenUsage:       tokenusagestore.NewUsage(database),
		Analytics:        analyticsstore.NewAnalytics(database),
		AgentCredentials: credentialstore.NewCredentials(database),
		SideQuestions:    sidequestionstore.NewSideQuestions(database),
		SandboxWrites:    sandboxstore.NewWrites(database),
		SandboxDomains:   sandboxstore.NewDomains(database),
		MemoryUsage:      usagelog.New(database),
	}
}
