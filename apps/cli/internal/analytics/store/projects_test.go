package store

import (
	"context"
	"slices"
	"testing"
	"time"
)

func TestAnalyticsStore_ProjectsWithUsageListsAttributedProjects(t *testing.T) {
	database := openAnalyticsTestDB(t)
	hourAgo := analyticsTestNow.Add(-time.Hour)
	for _, seed := range []usageSeed{
		{project: "pb", workspace: "b", path: "/b", at: hourAgo, total: 5},
		{project: "pa", workspace: "a", path: "/a", at: hourAgo, total: 5},
		{project: "pa", workspace: "a2", path: "/a2", at: hourAgo, total: 5},
		// Unattributed and out-of-range usage offers no project.
		{project: "", workspace: "x", path: "/x", at: hourAgo, total: 5},
		{project: "unknown", workspace: "gone", path: "/g", at: hourAgo, total: 5},
		{project: "pold", workspace: "old", path: "/o", at: analyticsTestNow.AddDate(0, 0, -20), total: 5},
	} {
		seed.agent, seed.model = "claude", "opus"
		insertUsage(t, database, seed)
	}

	filter := analyticsFilter(7)
	filter.ProjectID = "pa"
	result, err := NewAnalytics(database).ListProjectsWithUsage(context.Background(), filter)
	if err != nil || !slices.Equal(result.ProjectIDs, []string{"pa", "pb"}) {
		t.Fatalf("projects = %+v, %v", result, err)
	}
}
