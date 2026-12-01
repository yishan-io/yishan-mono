package daemon

import (
	"database/sql"

	analyticsstore "yishan/apps/cli/internal/analytics/store"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	preferencestore "yishan/apps/cli/internal/preferences/store"
	projectstore "yishan/apps/cli/internal/project/store"
	scheduledjobstore "yishan/apps/cli/internal/scheduledjob/store"
	tokenusagestore "yishan/apps/cli/internal/tokenusage/store"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

// stores holds the account's persistence adapters. Each one is built once
// here and shared by every service that needs it.
type stores struct {
	Workspaces   *workspacestore.Workspaces
	PullRequests *workspacestore.PullRequests
	Cleanups     *workspacestore.Cleanups
	Projects     *projectstore.Projects
	Preferences  *preferencestore.Preferences
	Tasks        *localtaskstore.Tasks
	Templates    *localtaskstore.Templates
	Jobs         *scheduledjobstore.Jobs
	TokenUsage   *tokenusagestore.Usage
	Analytics    *analyticsstore.Analytics
}

// newStores builds the stores over the account database and data dir.
func newStores(database *sql.DB, dataDir string) stores {
	return stores{
		Workspaces:   workspacestore.NewWorkspaces(database),
		PullRequests: workspacestore.NewPullRequests(database),
		Cleanups:     workspacestore.NewCleanups(database),
		Projects:     projectstore.NewProjects(database),
		Preferences:  preferencestore.NewPreferences(database),
		Tasks:        localtaskstore.NewTasks(database),
		Templates:    localtaskstore.NewTemplates(dataDir),
		Jobs:         scheduledjobstore.NewJobs(database),
		TokenUsage:   tokenusagestore.NewUsage(database),
		Analytics:    analyticsstore.NewAnalytics(database),
	}
}
