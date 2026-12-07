package store

import (
	"context"
	"slices"
	"testing"
	"time"
)

func TestAnalyticsStore_ProjectsWithUsageMapFoldersToWorkspaceIDs(t *testing.T) {
	database := openAnalyticsTestDB(t)
	hourAgo := analyticsTestNow.Add(-time.Hour)
	insertWorkspace(t, database, workspaceSeed{id: "folder-1", org: "o1", kind: "folder", status: "active",
		path: "/f", created: analyticsTestNow, updated: analyticsTestNow})
	for _, seed := range []usageSeed{
		{project: "pb", workspace: "b", path: "/b", at: hourAgo, total: 5},
		{project: "pa", workspace: "a", path: "/a", at: hourAgo, total: 5},
		// Folder usage carries no real project ID, however it was recorded.
		{project: "", workspace: "folder-1", path: "/f", at: hourAgo, total: 5},
		{project: "unknown", workspace: "folder-1", path: "/f", at: hourAgo, total: 5},
		// Unattributed and out-of-range usage offers no project.
		{project: "unknown", workspace: "gone", path: "/g", at: hourAgo, total: 5},
		{project: "pold", workspace: "old", path: "/o", at: analyticsTestNow.AddDate(0, 0, -20), total: 5},
	} {
		seed.agent, seed.model = "claude", "opus"
		insertUsage(t, database, seed)
	}

	filter := analyticsFilter(7)
	filter.ProjectID = "pa"
	result, err := NewAnalytics(database).ListProjectsWithUsage(context.Background(), filter)
	if err != nil || !slices.Equal(result.ProjectIDs, []string{"folder-1", "pa", "pb"}) {
		t.Fatalf("projects = %+v, %v", result, err)
	}
}

func TestAnalyticsStore_FolderFilterMatchesWorkspaceID(t *testing.T) {
	database := openAnalyticsTestDB(t)
	hourAgo := analyticsTestNow.Add(-time.Hour)
	for _, seed := range []usageSeed{
		{project: "unknown", workspace: "folder-1", path: "/f", at: hourAgo, total: 7},
		{project: "pa", workspace: "a", path: "/a", at: hourAgo, total: 100},
	} {
		seed.agent, seed.model = "claude", "opus"
		insertUsage(t, database, seed)
	}
	filter := analyticsFilter(7)
	filter.ProjectID = "folder-1"
	result, err := NewAnalytics(database).GetModelBreakdown(context.Background(), filter)
	if err != nil || len(result.Models) != 1 || result.Models[0].TotalTokens != 7 {
		t.Fatalf("breakdown = %+v, %v", result, err)
	}
}

func TestAnalyticsStore_FolderIsItsOwnPrimaryWorkspace(t *testing.T) {
	database := openAnalyticsTestDB(t)
	hourAgo := analyticsTestNow.Add(-time.Hour)
	insertWorkspace(t, database, workspaceSeed{id: "folder-1", org: "o1", kind: "folder", status: "active",
		path: "/f", created: analyticsTestNow, updated: analyticsTestNow})
	// Folder usage recorded under different placeholder project IDs is one workspace.
	for _, seed := range []usageSeed{
		{project: "", workspace: "folder-1", path: "/f", at: hourAgo, total: 3},
		{project: "unknown", workspace: "folder-1", path: "/f", at: hourAgo.Add(-time.Hour), total: 4},
		{project: "pa", workspace: "a", path: "/a", at: hourAgo, total: 5},
	} {
		seed.agent, seed.model = "claude", "opus"
		insertUsage(t, database, seed)
	}

	result, err := NewAnalytics(database).GetWorkspaceInsights(context.Background(), analyticsFilter(7))
	if err != nil || result.PrimaryWorkspaceCount != 2 || result.PrimaryWorkspaceTokens != 12 {
		t.Fatalf("primary summary = %+v, %v", result, err)
	}
	folder := result.TopPrimaryWorkspaces[0]
	if folder.ID != "folder-1" || folder.ProjectID != "folder-1" || folder.TotalTokens != 7 {
		t.Fatalf("folder = %+v", folder)
	}

	filter := analyticsFilter(7)
	filter.ProjectID = "folder-1"
	result, err = NewAnalytics(database).GetWorkspaceInsights(context.Background(), filter)
	if err != nil || result.PrimaryWorkspaceCount != 1 || result.TopPrimaryWorkspaces[0].ID != "folder-1" {
		t.Fatalf("folder-scoped = %+v, %v", result, err)
	}
}
