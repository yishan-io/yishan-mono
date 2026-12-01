package localtask_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/apperror"
	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/platform/sqlite"
)

func TestService_CreateDefaultsAndCompletesTask(t *testing.T) {
	deps, _, _ := testServiceDeps(t)

	service := domain.NewService(deps)
	createdValue, err := service.Create(context.Background(), domain.LocalTaskCreateParams{Title: "Ship RPCs"})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	created := createdValue
	if created.ID == "" || created.Status != domain.StatusNew || created.Priority != domain.PriorityMedium ||
		created.Tags == nil {
		t.Fatalf("created task = %#v", created)
	}

	completed := domain.StatusDone
	updatedValue, err := service.Update(
		context.Background(),
		domain.LocalTaskUpdateParams{ID: created.ID, Status: &completed},
	)
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	updated := updatedValue
	if updated.Status != domain.StatusDone || updated.CompletedAt == nil {
		t.Fatalf("updated task = %#v", updated)
	}
}

func TestService_CreatePersistsProjectOrganizationContext(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	projectID := "project-1"
	organizationID := "org-1"

	service := domain.NewService(deps)
	createdValue, err := service.Create(context.Background(), domain.LocalTaskCreateParams{
		ProjectID: &projectID, OrganizationID: &organizationID, Title: "Scoped task",
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	created := createdValue
	if created.ProjectID == nil || *created.ProjectID != projectID || created.OrganizationID == nil ||
		*created.OrganizationID != organizationID {
		t.Fatalf("created task = %#v", created)
	}
}

func TestService_CreateNotifiesTaskContextLifecycle(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	calls := 0
	deps.TaskContextsChanged = func() { calls++ }

	service := domain.NewService(deps)
	if _, err := service.Create(
		context.Background(),
		domain.LocalTaskCreateParams{Title: "Register context"},
	); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if calls != 1 {
		t.Fatalf("task context lifecycle calls = %d, want 1", calls)
	}
}

func TestService_UpdateTitleNotifiesTaskContextLifecycle(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Old title")
	var notifiedTaskID string
	var notifiedTitle string
	deps.TaskTitleChanged = func(_ context.Context, taskID string, taskTitle string) {
		notifiedTaskID = taskID
		notifiedTitle = taskTitle
	}

	newTitle := "New title"
	service := domain.NewService(deps)
	if _, err := service.Update(
		context.Background(),
		domain.LocalTaskUpdateParams{ID: task.ID, Title: &newTitle},
	); err != nil {
		t.Fatalf("Update: %v", err)
	}
	if notifiedTaskID != task.ID || notifiedTitle != newTitle {
		t.Fatalf("title notification = (%q, %q), want (%q, %q)", notifiedTaskID, notifiedTitle, task.ID, newTitle)
	}
}

func TestService_CreateRejectsFolderMetadataWithOrganization(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	projectID := "folder-1"
	projectKind := domain.ProjectKindFolder
	projectName := "Folder"
	organizationID := "org-1"

	service := domain.NewService(deps)
	_, err := service.Create(context.Background(), domain.LocalTaskCreateParams{
		ProjectID: &projectID, ProjectKind: &projectKind, ProjectName: &projectName,
		OrganizationID: &organizationID, Title: "Invalid folder task",
	})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Create error = %v, want invalid task", err)
	}
}

func TestService_CreateRejectsInvalidMetadata(t *testing.T) {
	deps, _, _ := testServiceDeps(t)

	service := domain.NewService(deps)
	_, err := service.Create(context.Background(), domain.LocalTaskCreateParams{Title: " ", Priority: "urgent"})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Create error = %v, want invalid task", err)
	}
}

func TestService_LinkWorkspaceRequiresPersistedLocalWorkspace(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	created, err := repository.Create(context.Background(), domain.Task{
		Title: "Link me", Status: domain.StatusProgressing, Priority: domain.PriorityMedium,
	})
	if err != nil {
		t.Fatalf("create task: %v", err)
	}

	service := domain.NewService(deps)
	_, err = service.LinkWorkspace(context.Background(), domain.LocalTaskLinkWorkspaceParams{
		TaskID: created.ID, WorkspaceID: "missing",
	})
	var workspaceErr *apperror.Error
	if !errors.As(err, &workspaceErr) || workspaceErr.Code != apperror.NotFound {
		t.Fatalf("LinkWorkspace error = %v, want workspace not found", err)
	}

	createWorkspace(t, workspaceStore, "workspace-1")
	linkedValue, err := service.LinkWorkspace(context.Background(), domain.LocalTaskLinkWorkspaceParams{
		TaskID: created.ID, WorkspaceID: "workspace-1",
	})
	if err != nil {
		t.Fatalf("LinkWorkspace: %v", err)
	}
	linked := linkedValue
	if linked.WorkspaceID != "workspace-1" {
		t.Fatalf("linked workspace = %#v", linked)
	}
}

func testServiceDeps(t *testing.T) (domain.Deps, *workspacestore.WorkspaceStore, *localtaskstore.LocalTaskStore) {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	workspaceStore := workspacestore.NewWorkspaceStore(database)
	repository := localtaskstore.NewLocalTaskStore(database)
	deps := domain.Deps{
		Repository:      repository,
		WorkspaceLookup: workspaceStore,
		KeyAllocator:    testKeyAllocator{},
	}
	return deps, workspaceStore, repository
}

func createWorkspace(t *testing.T, store *workspacestore.WorkspaceStore, workspaceID string) {
	t.Helper()
	err := store.Create(context.Background(), &workspace.Record{
		ID: workspaceID, Kind: "folder", Status: "active", LocalPath: "/tmp/" + workspaceID, State: "active",
	})
	if err != nil {
		t.Fatalf("create workspace: %v", err)
	}
}

func TestService_ListNormalizesWorkspaceFilter(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Filtered task")
	if _, err := repository.LinkWorkspace(context.Background(), domain.WorkspaceLink{
		LocalTaskID: task.ID, WorkspaceID: "workspace-1", Status: domain.StatusProgressing,
	}); err != nil {
		t.Fatalf("link workspace: %v", err)
	}
	workspaceID := "  workspace-1  "
	service := domain.NewService(deps)
	listedValue, err := service.List(context.Background(), domain.LocalTaskListParams{WorkspaceID: &workspaceID})
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	listed := listedValue
	if len(listed) != 1 || listed[0].ID != task.ID {
		t.Fatalf("listed tasks = %#v", listed)
	}
}

func createServiceTask(t *testing.T, repository domain.Repository, title string) domain.Task {
	t.Helper()
	task, err := repository.Create(context.Background(), domain.Task{
		Title: title, Status: domain.StatusProgressing, Priority: domain.PriorityMedium,
	})
	if err != nil {
		t.Fatalf("create task: %v", err)
	}
	return task
}

func TestService_MapsTagsAndListsSuggestions(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	createdValue, err := service.Create(context.Background(), domain.LocalTaskCreateParams{
		Title: "Tagged", Tags: []string{"  First  ", "second"},
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	created := createdValue
	if got, want := created.Tags, []string{"First", "second"}; !slices.Equal(got, want) {
		t.Fatalf("created tags = %#v, want %#v", got, want)
	}
	listedValue, err := service.List(context.Background(), domain.LocalTaskListParams{Tags: []string{" second "}})
	if err != nil || len(listedValue) != 1 {
		t.Fatalf("List tags = %#v, %v", listedValue, err)
	}
	searchedValue, err := service.Search(context.Background(), domain.LocalTaskSearchParams{
		Query: "Tagged", LocalTaskListParams: domain.LocalTaskListParams{Tags: []string{"First", "second"}},
	})
	if err != nil || len(searchedValue) != 1 {
		t.Fatalf("Search tags = %#v, %v", searchedValue, err)
	}

	cleared := []string{}
	updatedValue, err := service.Update(
		context.Background(),
		domain.LocalTaskUpdateParams{ID: created.ID, Tags: &cleared},
	)
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	if updated := updatedValue; updated.Tags == nil || len(updated.Tags) != 0 {
		t.Fatalf("updated tags = %#v, want non-nil empty", updated.Tags)
	}

	tagsValue, err := service.ListTags(context.Background())
	if err != nil {
		t.Fatalf("ListTags: %v", err)
	}
	if tags := tagsValue; !slices.Equal(tags, []string{"First", "second"}) {
		t.Fatalf("suggestion tags = %#v, want retained catalog names", tags)
	}
}

func TestService_ListsTagCatalogAndUpdatesColor(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	if _, err := service.Create(context.Background(), domain.LocalTaskCreateParams{
		Title: "Tagged", Tags: []string{"  First  "},
	}); err != nil {
		t.Fatalf("Create: %v", err)
	}

	catalogValue, err := deps.Repository.ListTags(context.Background())
	if err != nil {
		t.Fatalf("ListTagCatalog: %v", err)
	}
	catalog := catalogValue
	if len(catalog) != 1 || catalog[0].Key != "first" || catalog[0].Name != "First" || catalog[0].Color != nil {
		t.Fatalf("catalog = %#v", catalog)
	}

	blue := "#3B82F6"
	updatedValue, err := service.UpdateTagColor(context.Background(), domain.LocalTaskUpdateTagColorParams{
		Key: "first", Color: &blue,
	})
	if err != nil {
		t.Fatalf("UpdateTagColor: %v", err)
	}
	updated := updatedValue
	if updated.Color == nil || *updated.Color != blue {
		t.Fatalf("updated catalog tag = %#v", updated)
	}

	hex2 := "#123456"
	newTagValue, err := service.UpdateTagColor(context.Background(), domain.LocalTaskUpdateTagColorParams{
		Tag: " Cafe\u0301 ", Color: &hex2,
	})
	if err != nil {
		t.Fatalf("UpdateTagColor new display tag: %v", err)
	}
	newTag := newTagValue
	if newTag.Key != "café" || newTag.Name != "Café" || newTag.Color == nil || *newTag.Color != hex2 {
		t.Fatalf("new display tag catalog entry = %#v", newTag)
	}

	_, err = service.UpdateTagColor(context.Background(), domain.LocalTaskUpdateTagColorParams{Key: " first"})
	if !errors.Is(err, domain.ErrInvalidTagKey) {
		t.Fatalf("invalid key error = %v, want invalid tag key", err)
	}

	invalid := "magenta"
	_, err = service.UpdateTagColor(
		context.Background(),
		domain.LocalTaskUpdateTagColorParams{Key: "first", Color: &invalid},
	)
	if !errors.Is(err, domain.ErrInvalidTagColor) {
		t.Fatalf("invalid color error = %v, want invalid tag color", err)
	}
}

func TestService_MapsTagIDFilters(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	first, err := repository.CreateTag(context.Background(), domain.TagCreate{Name: "First"})
	if err != nil {
		t.Fatalf("CreateTag: %v", err)
	}
	service := domain.NewService(deps)
	if _, err := service.Create(
		context.Background(),
		domain.LocalTaskCreateParams{Title: "Tagged", TagRefs: []domain.TagRef{{ID: first.ID}}},
	); err != nil {
		t.Fatalf("Create: %v", err)
	}
	listValue, err := service.List(context.Background(), domain.LocalTaskListParams{TagIDs: []string{first.ID}})
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(listValue) != 1 {
		t.Fatalf("List tag IDs = %#v, want one task", listValue)
	}
	searchValue, err := service.Search(
		context.Background(),
		domain.LocalTaskSearchParams{
			Query:               "Tagged",
			LocalTaskListParams: domain.LocalTaskListParams{TagIDs: []string{first.ID}},
		},
	)
	if err != nil {
		t.Fatalf("Search: %v", err)
	}
	if len(searchValue) != 1 {
		t.Fatalf("Search tag IDs = %#v, want one task", searchValue)
	}
	for _, operation := range []struct {
		name string
		call func() error
	}{
		{"list", func() error {
			_, err := service.List(context.Background(), domain.LocalTaskListParams{TagIDs: []string{"missing"}})
			return err
		}},
		{"search", func() error {
			_, err := service.Search(context.Background(), domain.LocalTaskSearchParams{
				Query: "Tagged", LocalTaskListParams: domain.LocalTaskListParams{TagIDs: []string{first.ID, "missing"}},
			})
			return err
		}},
	} {
		t.Run(operation.name+" rejects unknown tag IDs", func(t *testing.T) {
			if err := operation.call(); !errors.Is(err, domain.ErrTagNotFound) {
				t.Fatalf("error = %v, want tag not found", err)
			}
		})
	}
	for _, operation := range []struct {
		name string
		call func() error
	}{
		{"list", func() error {
			_, err := service.List(context.Background(), domain.LocalTaskListParams{
				TagIDs: []string{first.ID, first.ID},
			})
			return err
		}},
		{"search", func() error {
			_, err := service.Search(context.Background(), domain.LocalTaskSearchParams{
				Query: "Tagged", LocalTaskListParams: domain.LocalTaskListParams{TagIDs: []string{first.ID, first.ID}},
			})
			return err
		}},
	} {
		t.Run(operation.name+" rejects duplicate tag IDs", func(t *testing.T) {
			if err := operation.call(); !errors.Is(err, domain.ErrInvalidTag) {
				t.Fatalf("error = %v, want invalid tag", err)
			}
		})
	}
	if _, err := service.List(
		context.Background(),
		domain.LocalTaskListParams{TagIDs: []string{" tag-1 "}},
	); !errors.Is(
		err,
		domain.ErrInvalidTag,
	) {
		t.Fatalf("List invalid tag ID error = %v, want invalid tag", err)
	}
}

func TestService_CreatesAndUpdatesTasksByTagReferenceIDs(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	first, err := repository.CreateTag(context.Background(), domain.TagCreate{Name: "First"})
	if err != nil {
		t.Fatalf("create first tag: %v", err)
	}
	second, err := repository.CreateTag(context.Background(), domain.TagCreate{Name: "Second"})
	if err != nil {
		t.Fatalf("create second tag: %v", err)
	}
	refs := []domain.TagRef{{ID: first.ID}}
	service := domain.NewService(deps)
	createdValue, err := service.Create(
		context.Background(),
		domain.LocalTaskCreateParams{Title: "Tag IDs", TagRefs: refs},
	)
	if err != nil {
		t.Fatalf("create with references: %v", err)
	}
	created := createdValue
	if !slices.Equal(created.TagRefs, []domain.TagRef{{ID: first.ID, Name: "First"}}) {
		t.Fatalf("created refs = %#v", created.TagRefs)
	}
	updatedRefs := []domain.TagRef{{ID: second.ID}}
	updatedValue, err := service.Update(
		context.Background(),
		domain.LocalTaskUpdateParams{ID: created.ID, TagRefs: &updatedRefs},
	)
	if err != nil {
		t.Fatalf("update with references: %v", err)
	}
	if updated := updatedValue; !slices.Equal(
		updated.TagRefs,
		[]domain.TagRef{{ID: second.ID, Name: "Second"}},
	) {
		t.Fatalf("updated refs = %#v", updated.TagRefs)
	}

	emptyLegacy := []string{}
	_, err = service.Create(
		context.Background(),
		domain.LocalTaskCreateParams{Title: "Mixed tags", Tags: emptyLegacy, TagRefs: updatedRefs},
	)
	if !errors.Is(err, domain.ErrInvalidTag) {
		t.Fatalf("mixed create error = %v, want invalid tag", err)
	}
	_, err = service.Update(
		context.Background(),
		domain.LocalTaskUpdateParams{ID: created.ID, Tags: &emptyLegacy, TagRefs: &updatedRefs},
	)
	if !errors.Is(err, domain.ErrInvalidTag) {
		t.Fatalf("mixed update error = %v, want invalid tag", err)
	}
}

type testKeyAllocator struct{}

func (testKeyAllocator) AllocateTaskKey(_ context.Context, request domain.KeyAllocationRequest) (string, error) {
	return fmt.Sprintf("TASK-%s", request.TaskID), nil
}
