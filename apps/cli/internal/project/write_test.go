package project_test

import (
	"context"
	"slices"
	"testing"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func createProject(t *testing.T, svc *project.Service, req rpc.ProjectCreateParams) project.WithWorkspaces {
	t.Helper()
	result, err := svc.Create(context.Background(), req)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if result.Project == nil {
		t.Fatalf("expected a project, got %#v", result)
	}
	return *result.Project
}

func TestCreate_StoresProjectAndPrimaryWorkspaceLocally(t *testing.T) {
	checkouts := &fakeCheckouts{remoteURL: "git@github.com:Acme/Repo.git"}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	created := createProject(t, svc, rpc.ProjectCreateParams{
		Name:       "Repo",
		TaskPrefix: "REPO",
		LocalPath:  "/src/repo",
	})
	if created.SourceType != "git" || created.RepoKey == nil || *created.RepoKey != "acme/repo" ||
		*created.RepoProvider != "github" {
		t.Fatalf("unexpected created project: %#v", created.Project)
	}
	if len(created.Workspaces) != 1 || created.Workspaces[0].Kind != "primary" ||
		created.Workspaces[0].NodeID != "node-1" ||
		created.Workspaces[0].LocalPath != "/src/repo" {
		t.Fatalf("expected this node's primary workspace, got %#v", created.Workspaces)
	}
	if !created.ContextEnabled || created.Icon != "folder" {
		t.Fatalf("expected defaults, got %#v", created.Project)
	}
	if !slices.Equal(checkouts.opened, []string{"/src/repo"}) || !slices.Equal(checkouts.synced, []bool{true}) {
		t.Fatalf("expected the checkout to be opened and linked, got %#v", checkouts)
	}
}

func TestCreate_PathWithoutGitMakesAFolderProject(t *testing.T) {
	checkouts := &fakeCheckouts{isFolder: true}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	created := createProject(t, svc, rpc.ProjectCreateParams{
		Name: " Notes ", TaskPrefix: "NOTE", LocalPath: "/notes",
	})
	if created.Name != "Notes" || created.SourceType != project.SourceFolder || created.IsGit() ||
		created.RepoKey != nil || created.RepoURL != nil {
		t.Fatalf("unexpected folder project: %#v", created.Project)
	}
	if len(created.Workspaces) != 1 || created.Workspaces[0].Kind != workspace.KindPrimary ||
		created.Workspaces[0].ProjectID != created.ID || created.Workspaces[0].LocalPath != "/notes" {
		t.Fatalf("expected one primary workspace at the folder, got %#v", created.Workspaces)
	}
	if !slices.Equal(checkouts.opened, []string{"/notes"}) {
		t.Fatalf("expected the folder to be opened, got %#v", checkouts.opened)
	}
}

func TestCreate_FolderProjectStartsWithoutContextLink(t *testing.T) {
	checkouts := &fakeCheckouts{isFolder: true}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	isEnabled := true
	created := createProject(t, svc, rpc.ProjectCreateParams{
		Name: "Notes", TaskPrefix: "NOTE", LocalPath: "/notes", ContextEnabled: &isEnabled,
	})
	if created.ContextEnabled || len(checkouts.synced) != 0 {
		t.Fatalf("expected no context for a folder project, got enabled=%v synced=%v",
			created.ContextEnabled, checkouts.synced)
	}
}

func TestUpdate_MovesAFolderProjectToAnyDirectory(t *testing.T) {
	checkouts := &fakeCheckouts{isFolder: true}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	created := createProject(t, svc, rpc.ProjectCreateParams{
		Name: "Notes", TaskPrefix: "NOTE", LocalPath: "/notes",
	})
	path := "/elsewhere"
	updated, err := svc.Update(context.Background(), rpc.ProjectUpdateParams{ProjectID: created.ID, LocalPath: &path})
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if updated.Workspaces[0].LocalPath != "/elsewhere" || updated.Workspaces[0].ID != created.Workspaces[0].ID {
		t.Fatalf("expected the primary workspace to move, got %#v", updated.Workspaces)
	}
}

func TestCreate_RejectsAUsedPathBeforeWriting(t *testing.T) {
	checkouts := &fakeCheckouts{usedPath: "/src/repo"}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	if _, err := svc.Create(context.Background(), rpc.ProjectCreateParams{
		Name: "Repo", TaskPrefix: "REPO", LocalPath: "/src/repo",
	}); err == nil {
		t.Fatal("expected a used path to be rejected")
	}
	if projects := listWithWorkspaces(t, svc); len(projects) != 0 || len(checkouts.opened) != 0 {
		t.Fatalf("expected nothing to be created, got %#v", projects)
	}
}

func TestCreate_WithoutContextDoesNotLink(t *testing.T) {
	checkouts := &fakeCheckouts{}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	isEnabled := false
	createProject(t, svc, rpc.ProjectCreateParams{
		Name: "Repo", TaskPrefix: "REPO", LocalPath: "/src", ContextEnabled: &isEnabled,
	})
	if len(checkouts.synced) != 0 {
		t.Fatalf("expected no context link, got %v", checkouts.synced)
	}
}

func TestCreate_GitLocalProjectIsKeyedByItsOwnID(t *testing.T) {
	svc, _ := newLocalTestService(t)
	created := createProject(
		t,
		svc,
		rpc.ProjectCreateParams{
			Name:       "Local",
			TaskPrefix: "LOCA",
			LocalPath:  "/src/local",
		},
	)
	if created.SourceType != "git-local" || created.RepoKey == nil || *created.RepoKey != created.ID {
		t.Fatalf("unexpected git-local project: %#v", created.Project)
	}
}

func TestCreate_RejectsAProjectWithoutASource(t *testing.T) {
	svc, _ := newLocalTestService(t)
	_, err := svc.Create(context.Background(), rpc.ProjectCreateParams{
		Name: "Repo", TaskPrefix: "REPO",
	})
	if err == nil {
		t.Fatal("expected a project without a path or URL to be rejected")
	}
}

func TestCreate_RejectsADuplicatePrefix(t *testing.T) {
	svc, _ := newLocalTestService(t)
	createProject(t, svc, rpc.ProjectCreateParams{
		Name: "One", TaskPrefix: "REPO", LocalPath: "/src/one",
	})
	if _, err := svc.Create(
		context.Background(),
		rpc.ProjectCreateParams{Name: "Two", TaskPrefix: "REPO", LocalPath: "/src/two"},
	); err == nil {
		t.Fatal("expected a duplicate prefix to be rejected")
	}
}

func TestCreate_RejectsInvalidInput(t *testing.T) {
	svc, _ := newLocalTestService(t)
	for _, req := range []rpc.ProjectCreateParams{
		{Name: "", TaskPrefix: "REPO"},
		{Name: "Repo", TaskPrefix: "PERS"},
		{Name: "Repo", TaskPrefix: "REPO", RepoURL: "not a url"},
	} {
		if _, err := svc.Create(context.Background(), req); err == nil {
			t.Fatalf("expected %#v to be rejected", req)
		}
	}
}

func TestUpdate_MovesPrimaryWorkspace(t *testing.T) {
	svc, _ := newLocalTestService(t)
	created := createProject(
		t,
		svc,
		rpc.ProjectCreateParams{Name: "Repo", TaskPrefix: "REPO", LocalPath: "/old"},
	)
	name, path := "Renamed", "/new"
	result, err := svc.Update(
		context.Background(),
		rpc.ProjectUpdateParams{ProjectID: created.ID, Name: &name, LocalPath: &path},
	)
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	updated := result
	if updated.Name != "Renamed" || updated.Workspaces[0].LocalPath != "/new" ||
		updated.Workspaces[0].ID != created.Workspaces[0].ID {
		t.Fatalf("unexpected update: %#v", updated)
	}
}

func TestUpdate_OpensTheMovedPrimaryAndLinksIt(t *testing.T) {
	checkouts := &fakeCheckouts{}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	created := createProject(t, svc, rpc.ProjectCreateParams{
		Name: "Repo", TaskPrefix: "REPO", LocalPath: "/old",
	})
	update := func(req rpc.ProjectUpdateParams) error {
		req.ProjectID = created.ID
		_, err := svc.Update(context.Background(), req)
		return err
	}
	same, moved, disabled := " /old ", "/new", false
	if err := update(rpc.ProjectUpdateParams{LocalPath: &same}); err != nil {
		t.Fatal(err)
	}
	if len(checkouts.opened) != 1 || len(checkouts.synced) != 1 {
		t.Fatalf("an unchanged path does nothing, got %#v", checkouts)
	}
	if err := update(rpc.ProjectUpdateParams{LocalPath: &moved}); err != nil {
		t.Fatal(err)
	}
	if err := update(rpc.ProjectUpdateParams{ContextEnabled: &disabled}); err != nil {
		t.Fatal(err)
	}
	if err := update(rpc.ProjectUpdateParams{ContextEnabled: &disabled}); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(checkouts.opened, []string{"/old", "/new"}) ||
		!slices.Equal(checkouts.synced, []bool{true, true, false}) {
		t.Fatalf("unexpected workspace changes: %#v", checkouts)
	}
}

func TestUpdate_RejectsAnInvalidPathBeforeWriting(t *testing.T) {
	checkouts := &fakeCheckouts{usedPath: "/used"}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	created := createProject(t, svc, rpc.ProjectCreateParams{
		Name: "Repo", TaskPrefix: "REPO", LocalPath: "/old",
	})
	name := "Renamed"
	for _, path := range []string{"", "/used", "/folder"} {
		checkouts.isFolder = path == "/folder"
		if _, err := svc.Update(context.Background(), rpc.ProjectUpdateParams{
			ProjectID: created.ID, Name: &name, LocalPath: &path,
		}); err == nil {
			t.Errorf("expected path %q to be rejected", path)
		}
	}
	stored := listWithWorkspaces(t, svc)[0]
	if stored.Name != "Repo" || stored.Workspaces[0].LocalPath != "/old" || len(checkouts.opened) != 1 {
		t.Fatalf("expected no change, got %#v", stored)
	}
}

func TestUpdate_AcceptsAnEmptyPathForAProjectWithoutCheckout(t *testing.T) {
	svc, _ := newLocalTestService(t)
	created := createProject(t, svc, rpc.ProjectCreateParams{
		Name: "Repo", TaskPrefix: "REPO", RepoURL: "https://github.com/acme/repo",
	})
	path := ""
	if _, err := svc.Update(context.Background(), rpc.ProjectUpdateParams{
		ProjectID: created.ID, LocalPath: &path,
	}); err != nil {
		t.Fatal(err)
	}
}

func TestDelete_ReleasesThePrimaryAndRemovesTheProject(t *testing.T) {
	checkouts := &fakeCheckouts{}
	svc, _ := newTestServiceWithCheckouts(t, checkouts)
	created := createProject(
		t,
		svc,
		rpc.ProjectCreateParams{Name: "Repo", TaskPrefix: "REPO", LocalPath: "/src"},
	)
	if _, err := svc.Delete(
		context.Background(),
		rpc.ProjectRefParams{ProjectID: created.ID},
	); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if !slices.Equal(checkouts.released, []string{created.Workspaces[0].ID}) {
		t.Fatalf("expected the primary workspace to be released, got %v", checkouts.released)
	}
	if projects := listWithWorkspaces(t, svc); len(projects) != 0 {
		t.Fatalf("deleted project must be gone, got %#v", projects)
	}
	createProject(
		t,
		svc,
		rpc.ProjectCreateParams{Name: "Repo", TaskPrefix: "REPO", LocalPath: "/src"},
	)
}

func TestPromoteGit_OnlyPromotesGitLocalProjects(t *testing.T) {
	svc, _ := newLocalTestService(t)
	local := createProject(
		t,
		svc,
		rpc.ProjectCreateParams{
			Name:       "Local",
			TaskPrefix: "LOCA",
			LocalPath:  "/src/local",
		},
	)
	result, err := svc.PromoteGit(
		context.Background(),
		rpc.ProjectPromoteGitParams{
			ProjectID: local.ID,
			RemoteURL: "https://github.com/acme/local.git",
		},
	)
	if err != nil {
		t.Fatalf("promote: %v", err)
	}
	promoted := result
	if promoted.SourceType != "git" || *promoted.RepoKey != "acme/local" || *promoted.RepoProvider != "github" {
		t.Fatalf("unexpected promotion: %#v", promoted)
	}
	if _, err := svc.PromoteGit(
		context.Background(),
		rpc.ProjectPromoteGitParams{
			ProjectID: local.ID,
			RemoteURL: "https://github.com/acme/local.git",
		},
	); err == nil {
		t.Fatal("a git project must not be promoted again")
	}
}

func TestEnsureTaskPrefix_AssignsAFreeLegacyCandidate(t *testing.T) {
	svc, database := newLocalTestService(t)
	store := projectstore.NewProjects(database)
	taken := "MYPRO"
	for _, project := range []project.Project{
		{ID: "other", Name: "Other", SourceType: "unknown", TaskPrefix: &taken},
		{ID: "legacy", Name: "my-project", SourceType: "unknown"},
	} {
		if err := store.Create(context.Background(), project, nil); err != nil {
			t.Fatalf("seed: %v", err)
		}
	}
	result, err := svc.EnsureTaskPrefix(
		context.Background(),
		rpc.ProjectRefParams{ProjectID: "legacy"},
	)
	if err != nil {
		t.Fatalf("ensure: %v", err)
	}
	prefix := result.TaskPrefix
	if prefix == nil || *prefix != "MYPMV" {
		t.Fatalf("expected first free legacy prefix MYPMV, got %v", result)
	}
	again, _, _ := svc.TaskPrefix(context.Background(), "legacy")
	if again != *prefix {
		t.Fatalf("prefix must be stable, got %q then %q", *prefix, again)
	}
}
