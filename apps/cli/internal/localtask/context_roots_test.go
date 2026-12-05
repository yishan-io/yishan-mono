package localtask_test

import (
	"context"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
)

func TestService_ListContextRootsUsesTheDataDirForProjectlessTask(t *testing.T) {
	t.Setenv("HOME", t.TempDir()) // the global context path is under the home directory
	t.Setenv("YISHAN_HOME", "")
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Global task context")

	service := domain.NewService(deps)
	roots, err := service.ListContextRoots(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	wantDirectory, err := domain.DefaultContextPath(task)
	if err != nil {
		t.Fatal(err)
	}
	if len(roots) != 1 || roots[0].Directory != wantDirectory || roots[0].ProjectID != "" {
		t.Fatalf("roots = %#v", roots)
	}
}

func TestService_ListContextRootsIncludesProjectTaskWithoutWorkspace(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	deps.DataDir = t.TempDir()
	task := createProjectServiceTask(t, repository, "project-1")

	roots, err := domain.NewService(deps).ListContextRoots(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	wantDirectory, err := domain.ContextPath(deps.DataDir, task)
	if err != nil {
		t.Fatal(err)
	}
	if len(roots) != 1 || roots[0].Directory != wantDirectory || roots[0].ProjectID != "project-1" {
		t.Fatalf("roots = %#v", roots)
	}
}
