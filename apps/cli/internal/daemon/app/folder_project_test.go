package app

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

// TestFolderProject_WorksLikeAnyProject creates a project from a directory
// without git and checks that what hangs off a project reaches it: its open
// workspace carries the project id (the scope of agent sessions, memory and
// yishan mcp), and Local Tasks and scheduled jobs belong to it.
func TestFolderProject_WorksLikeAnyProject(t *testing.T) {
	ctx := context.Background()
	application, err := Bootstrap(Config{
		NodeID: "node-1", Database: openTestDB(t), CacheDir: t.TempDir(), DataDir: t.TempDir(),
		TokenUsage: &recordingTokenUsage{},
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	defer application.Close()
	dir := evalSymlinks(t, t.TempDir())

	created, err := application.svc.Projects.Create(ctx, rpc.ProjectCreateParams{
		Name: "Notes", TaskPrefix: "NOTE", LocalPath: dir,
	})
	if err != nil || created.Project == nil || len(created.Project.Workspaces) != 1 {
		t.Fatalf("create = %#v, %v", created, err)
	}
	projectID := created.Project.ID
	ws, err := application.svc.Workspaces.GetWorkspace(created.Project.Workspaces[0].ID)
	if err != nil || ws.ProjectID != projectID || !ws.NonGit || ws.Path != dir {
		t.Fatalf("open workspace = %#v, %v; want the folder project's non-git workspace", ws, err)
	}
	if !application.infra.Watcher.IsWatching(dir) {
		t.Fatal("expected the folder project's workspace to be watched")
	}

	task, err := application.svc.LocalTasks.Create(ctx, localtask.CreateParams{Title: "Write", ProjectID: &projectID})
	if err != nil || task.TaskKey == nil || *task.TaskKey != "NOTE-1" {
		t.Fatalf("task = %#v, %v; want a NOTE key", task, err)
	}
	automation, err := application.svc.Automations.Create(ctx, rpc.AutomationCreateParams{
		ProjectID: projectID, Name: "Digest",
		Trigger: rpc.AutomationTriggerInput{Source: "schedule",
			Schedule: &rpc.AutomationSchedule{CronExpression: "0 9 * * *"}},
		Action: rpc.AutomationActionInput{Kind: "agent_run", AgentRun: &rpc.AutomationAgentRun{Prompt: "Summarize"}},
	})
	if err != nil || automation.ProjectID != projectID {
		t.Fatalf("automation = %#v, %v; want an automation of the folder project", automation, err)
	}
}
