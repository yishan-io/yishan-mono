package service

import (
	"context"
	"errors"
	"strings"
	"testing"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/workspace"
)

func newPrepareTestService(t *testing.T) *Service {
	t.Helper()
	service := New(Deps{NodeID: "node-local"})
	service.setTestDatabase(openMigratedTestDB(t))
	return service
}

func TestPrepare_ValidatesAndDefaultsTaskRunAgentKind(t *testing.T) {
	testCases := []struct {
		name          string
		agentKind     string
		wantAgentKind string
		wantErr       string
	}{
		{name: "defaults omitted kind to the Yishan agent", wantAgentKind: "ys"},
		{
			name:      "rejects pi, which no longer runs task runs",
			agentKind: "pi",
			wantErr:   "unsupported task-run agent kind \"pi\"",
		},
		{name: "accepts Claude Code", agentKind: "claude", wantAgentKind: "claude"},
		{
			name:      "rejects Pi subagent definition",
			agentKind: "builder",
			wantErr:   "unsupported task-run agent kind \"builder\"",
		},
		{
			name:      "rejects other agent CLI",
			agentKind: "opencode",
			wantErr:   "unsupported task-run agent kind \"opencode\"",
		},
	}

	for _, testCase := range testCases {
		t.Run(testCase.name, func(t *testing.T) {
			service := newPrepareTestService(t)
			seedCreateProject(t, service, "acme/repo", "/tmp/primary-repo", project.Project{})
			plan, err := service.prepare(context.Background(), workspace.CreateCommand{
				ProjectID: "project-1", Branch: "feature/test", SourceBranch: "main",
				TaskRun: &workspace.TaskRunConfig{AgentKind: testCase.agentKind},
			})
			if testCase.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), testCase.wantErr) {
					t.Fatalf("err = %v, want error containing %q", err, testCase.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("prepare: %v", err)
			}
			if plan.LocalCreate.TaskRun == nil || plan.LocalCreate.TaskRun.AgentKind != testCase.wantAgentKind {
				t.Fatalf("task run = %#v, want kind %q", plan.LocalCreate.TaskRun, testCase.wantAgentKind)
			}
		})
	}
}

func TestPrepare_CompletesTheCommandFromItsProject(t *testing.T) {
	service := newPrepareTestService(t)
	seedCreateProject(t, service, "acme/repo", "/tmp/primary-repo", project.Project{
		SetupScript: " npm install ", ContextEnabled: true,
	})
	plan, err := service.prepare(context.Background(), workspace.CreateCommand{
		ProjectID: "project-1", Branch: " feature/test ", SourceBranch: " main ",
	})
	if err != nil {
		t.Fatalf("prepare: %v", err)
	}
	want := workspace.CreateRequest{
		ID: plan.WorkspaceID, NodeID: "node-local", ProjectID: "project-1",
		RepoKey: "acme/repo", WorkspaceName: "feature/test", SourcePath: "/tmp/primary-repo",
		TargetBranch: "feature/test", SourceBranch: "main", ContextEnabled: true, SetupHook: "npm install",
	}
	if *plan.LocalCreate != want || plan.WorkspaceID == "" {
		t.Fatalf("create = %#v, want %#v", *plan.LocalCreate, want)
	}
	if plan.Registration.NodeID != "node-local" ||
		plan.Registration.Branch != "feature/test" || plan.Registration.Kind != workspace.KindWorktree {
		t.Fatalf("registration = %#v", plan.Registration)
	}
}

func TestPrepare_UsesTheProjectIDWithoutARepoKey(t *testing.T) {
	service := newPrepareTestService(t)
	seedCreateProject(t, service, "", "/tmp/primary-repo", project.Project{})
	plan, err := service.prepare(context.Background(), workspace.CreateCommand{
		ProjectID: "project-1", Branch: "feature", SourceBranch: "main",
	})
	if err != nil || plan.LocalCreate.RepoKey != "project-1" {
		t.Fatalf("plan = %#v, err = %v", plan.LocalCreate, err)
	}
}

func TestPrepare_RejectsIncompleteCommands(t *testing.T) {
	service := newPrepareTestService(t)
	seedCreateProject(t, service, "acme/repo", "/tmp/primary-repo", project.Project{})
	for _, command := range []workspace.CreateCommand{
		{Branch: "feature", SourceBranch: "main"},
		{ProjectID: "project-1", Branch: " ", SourceBranch: "main"},
		{ProjectID: "project-1", Branch: "feature"},
		{ProjectID: "missing", Branch: "feature", SourceBranch: "main"},
	} {
		if _, err := service.prepare(context.Background(), command); err == nil {
			t.Errorf("expected %#v to be rejected", command)
		}
	}
}

func TestPrepare_RejectsAProjectWithoutSource(t *testing.T) {
	service := newPrepareTestService(t)
	service.deps.Project = func(context.Context, string) (project.Project, bool, error) {
		return project.Project{ID: "project-1"}, true, nil
	}
	_, err := service.prepare(context.Background(), workspace.CreateCommand{
		ProjectID: "project-1", Branch: "feature", SourceBranch: "main",
	})
	if err == nil || !strings.Contains(err.Error(), "no local path") {
		t.Fatalf("err = %v, want a missing source", err)
	}
}

func TestPrepare_RejectsAFolderProject(t *testing.T) {
	service := newPrepareTestService(t)
	seedCreateProject(t, service, "", "/tmp/notes", project.Project{Name: "Notes", SourceType: project.SourceFolder})
	_, err := service.prepare(context.Background(), workspace.CreateCommand{
		ProjectID: "project-1", Branch: "feature", SourceBranch: "main",
	})
	var appErr *apperror.Error
	if !errors.As(err, &appErr) || appErr.Code != apperror.InvalidParams ||
		!strings.Contains(err.Error(), "not a Git project") {
		t.Fatalf("err = %v, want a refused worktree for a folder project", err)
	}
}
