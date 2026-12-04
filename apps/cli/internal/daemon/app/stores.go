package app

import (
	"database/sql"

	analyticsstore "yishan/apps/cli/internal/analytics/store"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	credentialstore "yishan/apps/cli/internal/nativeagent/store"
	preferencestore "yishan/apps/cli/internal/preferences/store"
	projectstore "yishan/apps/cli/internal/project/store"
	scheduledjobstore "yishan/apps/cli/internal/scheduledjob/store"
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
	Jobs         *scheduledjobstore.Jobs
	TokenUsage   *tokenusagestore.Usage
	Analytics    *analyticsstore.Analytics
	// AgentCredentials holds the Yishan agent's sealed provider credentials.
	AgentCredentials *credentialstore.Credentials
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
		Jobs:             scheduledjobstore.NewJobs(database),
		TokenUsage:       tokenusagestore.NewUsage(database),
		Analytics:        analyticsstore.NewAnalytics(database),
		AgentCredentials: credentialstore.NewCredentials(database),
	}
}
