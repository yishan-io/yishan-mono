package project_test

import (
	"context"
	"slices"
	"strings"
	"testing"

	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
)

func createFolderProject(t *testing.T, checkouts *fakeCheckouts) (*project.Service, project.WithWorkspaces) {
	t.Helper()
	checkouts.isFolder = true
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	created := createProject(t, svc, rpc.ProjectCreateParams{Name: "Notes", TaskPrefix: "NOTE", LocalPath: "/notes"})
	return svc, created
}

func TestUpgradeToGit_KeepsTheProjectAndReopensItsWorkspace(t *testing.T) {
	checkouts := &fakeCheckouts{}
	svc, created := createFolderProject(t, checkouts)
	checkouts.isFolder, checkouts.remoteURL = false, "https://github.com/acme/notes.git"

	upgraded, err := svc.UpgradeToGit(context.Background(), rpc.ProjectRefParams{ProjectID: created.ID})
	if err != nil {
		t.Fatalf("upgrade: %v", err)
	}
	if upgraded.ID != created.ID || upgraded.SourceType != project.SourceGit || !upgraded.IsGit() ||
		*upgraded.RepoKey != "acme/notes" || *upgraded.RepoURL != "https://github.com/acme/notes.git" {
		t.Fatalf("unexpected upgraded project: %#v", upgraded.Project)
	}
	if len(upgraded.Workspaces) != 1 || upgraded.Workspaces[0].ID != created.Workspaces[0].ID {
		t.Fatalf("expected the same primary workspace, got %#v", upgraded.Workspaces)
	}
	if !slices.Equal(checkouts.opened, []string{"/notes", "/notes"}) {
		t.Fatalf("expected the workspace to be opened again, got %#v", checkouts.opened)
	}
}

func TestUpgradeToGit_WithoutARemoteMakesAGitLocalProject(t *testing.T) {
	checkouts := &fakeCheckouts{}
	svc, created := createFolderProject(t, checkouts)
	checkouts.isFolder = false

	upgraded, err := svc.UpgradeToGit(context.Background(), rpc.ProjectRefParams{ProjectID: created.ID})
	if err != nil {
		t.Fatalf("upgrade: %v", err)
	}
	if upgraded.SourceType != project.SourceGitLocal || *upgraded.RepoKey != created.ID || upgraded.RepoURL != nil {
		t.Fatalf("unexpected upgraded project: %#v", upgraded.Project)
	}
}

func TestUpgradeToGit_Refuses(t *testing.T) {
	cases := []struct {
		name    string
		prepare func(*fakeCheckouts)
		want    string
	}{
		{"a folder without git", func(*fakeCheckouts) {}, "not a Git repository"},
		{"a folder inside another repository", func(f *fakeCheckouts) {
			f.isFolder, f.repositoryRoot = false, "/"
		}, "inside the Git repository at /"},
		{"a repository without commits", func(f *fakeCheckouts) {
			f.isFolder, f.noCommits = false, true
		}, "has no commits yet"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			checkouts := &fakeCheckouts{}
			svc, created := createFolderProject(t, checkouts)
			tc.prepare(checkouts)

			_, err := svc.UpgradeToGit(context.Background(), rpc.ProjectRefParams{ProjectID: created.ID})
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("error = %v, want %q", err, tc.want)
			}
			stored, _, _ := svc.Project(context.Background(), created.ID)
			if stored.SourceType != project.SourceFolder {
				t.Fatalf("expected the project to stay a folder project, got %q", stored.SourceType)
			}
		})
	}
}

func TestUpgradeToGit_RefusesAGitProject(t *testing.T) {
	svc, _ := newLocalTestService(t)
	created := createProject(t, svc, rpc.ProjectCreateParams{Name: "App", TaskPrefix: "APP", LocalPath: "/app"})

	_, err := svc.UpgradeToGit(context.Background(), rpc.ProjectRefParams{ProjectID: created.ID})
	if err == nil || !strings.Contains(err.Error(), "already a Git project") {
		t.Fatalf("error = %v, want already a Git project", err)
	}
}
