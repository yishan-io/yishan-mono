package localtask_test

import (
	"context"
	"errors"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
)

func TestService_CreateReservesPersonalAndProjectKeys(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	keys := &recordingKeyStore{TaskStore: repository}
	deps.TaskStore = keys
	service := domain.NewService(deps)
	personal := createTaskWithKey(t, service, domain.CreateParams{Title: "Personal"})
	projectID, organizationID := "project-1", "org-1"
	project := createTaskWithKey(
		t,
		service,
		domain.CreateParams{Title: "Project", ProjectID: &projectID, OrganizationID: &organizationID},
	)
	if *personal.TaskKey != "PERS-1" || *project.TaskKey != "PROJ-1" {
		t.Fatalf("created keys = %q, %q", *personal.TaskKey, *project.TaskKey)
	}
	want := []string{domain.PersonalKeyScope, domain.ProjectKeyScope(projectID)}
	if len(keys.scopes) != 2 || keys.scopes[0] != want[0] || keys.scopes[1] != want[1] {
		t.Fatalf("allocation scopes = %#v, want %#v", keys.scopes, want)
	}
}

func TestService_CreateRetriesAfterLocalWriteFailure(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	keys := &recordingKeyStore{TaskStore: &failingCreateTaskStore{TaskStore: repository, failures: 1}}
	deps.TaskStore = keys
	request := domain.CreateParams{ID: "d1f47ed0-8035-452e-9419-6bff5ea1c635", Title: "Retry me"}

	service := domain.NewService(deps)
	if _, err := service.Create(context.Background(), request); err == nil {
		t.Fatal("expected local task create failure")
	}
	created, err := service.Create(context.Background(), request)
	if err != nil {
		t.Fatalf("retry create: %v", err)
	}
	if created.ID != request.ID || created.TaskKey == nil {
		t.Fatalf("created task = %#v, want ID %q with a key", created, request.ID)
	}
	assertTaskKey(t, repository, request.ID, *created.TaskKey)
	if len(keys.scopes) != 2 {
		t.Fatalf("allocations = %#v, want one per attempt", keys.scopes)
	}
}

func TestService_CreateReturnsExistingTaskForRetry(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	keys := &recordingKeyStore{TaskStore: repository}
	deps.TaskStore = keys
	request := domain.CreateParams{ID: "d8a6e245-651a-4650-836e-c80bdf75e90a", Title: "Retry me"}

	service := domain.NewService(deps)
	firstValue, err := service.Create(context.Background(), request)
	if err != nil {
		t.Fatalf("first create: %v", err)
	}
	secondValue, err := service.Create(context.Background(), request)
	if err != nil {
		t.Fatalf("retry create: %v", err)
	}
	if firstValue.ID != secondValue.ID || len(keys.scopes) != 1 {
		t.Fatalf("create retries = %#v, allocations = %#v", secondValue, keys.scopes)
	}
}

func TestService_CreateDoesNotPersistTaskWhenAllocationFails(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	keys := &recordingKeyStore{TaskStore: repository, err: errors.New("disk full")}
	deps.TaskStore = keys
	service := domain.NewService(deps)
	_, err := service.Create(context.Background(), domain.CreateParams{Title: "Offline"})
	var allocationErr *domain.KeyAllocationError
	if !errors.As(err, &allocationErr) || !errors.Is(err, keys.err) {
		t.Fatalf("Create error = %v, want actionable allocation error", err)
	}
	tasks, err := repository.List(context.Background(), domain.TaskFilter{})
	if err != nil || len(tasks) != 0 {
		t.Fatalf("persisted tasks = %#v, %v; want none", tasks, err)
	}
}

// recordingKeyStore records task key scopes and can fail key allocation.
type recordingKeyStore struct {
	domain.TaskStore
	scopes []string
	err    error
}

func (store *recordingKeyStore) NextTaskKey(ctx context.Context, scope string, prefix string) (string, error) {
	store.scopes = append(store.scopes, scope)
	if store.err != nil {
		return "", store.err
	}
	return store.TaskStore.NextTaskKey(ctx, scope, prefix)
}

func createTaskWithKey(t *testing.T, service *domain.Service, request domain.CreateParams) domain.Task {
	t.Helper()
	created, err := service.Create(context.Background(), request)
	if err != nil {
		t.Fatalf("create task: %v", err)
	}
	return created
}

func assertTaskKey(t *testing.T, repository domain.TaskStore, taskID string, wantKey string) {
	t.Helper()
	task, err := repository.Get(context.Background(), taskID)
	if err != nil || task.TaskKey == nil || *task.TaskKey != wantKey {
		t.Fatalf("task key = %#v, %v; want %q", task, err, wantKey)
	}
}

func TestService_KeySurvivesGetListSearchAndUpdate(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	created := createTaskWithKey(t, service, domain.CreateParams{Title: "Keyed searchable"})
	newTitle := "Keyed updated"
	updatedValue, err := service.Update(
		context.Background(),
		domain.UpdateParams{ID: created.ID, Title: &newTitle},
	)
	if err != nil {
		t.Fatalf("update task: %v", err)
	}
	listedValue, err := service.List(context.Background(), domain.ListParams{})
	if err != nil {
		t.Fatalf("list tasks: %v", err)
	}
	searchedValue, err := service.Search(context.Background(), domain.SearchParams{Query: "updated"})
	if err != nil {
		t.Fatalf("search tasks: %v", err)
	}
	assertTaskKeyValue(t, updatedValue, *created.TaskKey)
	assertTaskKeyValue(t, listedValue[0], *created.TaskKey)
	assertTaskKeyValue(t, searchedValue[0].Task, *created.TaskKey)
}

func assertTaskKeyValue(t *testing.T, task domain.Task, wantKey string) {
	t.Helper()
	if task.TaskKey == nil || *task.TaskKey != wantKey {
		t.Fatalf("task key = %v, want %q", task.TaskKey, wantKey)
	}
}

type failingCreateTaskStore struct {
	domain.TaskStore
	failures int
}

func (repository *failingCreateTaskStore) Create(ctx context.Context, task domain.Task) (domain.Task, error) {
	if repository.failures > 0 {
		repository.failures--
		return domain.Task{}, errors.New("local create failed")
	}
	return repository.TaskStore.Create(ctx, task)
}

func TestService_CreateReturnsExistingTaskWhenConcurrentCreatesShareID(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	allocator := &concurrentKeyStore{TaskStore: repository, ready: make(chan struct{}), release: make(chan struct{})}
	deps.TaskStore = allocator
	request := domain.CreateParams{ID: "b51bcecd-87d0-4dea-a4dc-725ae5fe1d38", Title: "Concurrent"}
	results := make(chan domain.Task, 2)
	errors := make(chan error, 2)
	service := domain.NewService(deps)
	for range 2 {
		go func() {
			created, err := service.Create(context.Background(), request)
			if err != nil {
				errors <- err
				return
			}
			results <- created
		}()
	}
	<-allocator.ready
	<-allocator.ready
	close(allocator.release)
	for range 2 {
		select {
		case err := <-errors:
			t.Fatalf("concurrent create: %v", err)
		case created := <-results:
			if created.ID != request.ID {
				t.Fatalf("created ID = %q, want %q", created.ID, request.ID)
			}
		}
	}
}

// concurrentKeyStore blocks key allocation until both creates reach it.
type concurrentKeyStore struct {
	domain.TaskStore
	ready   chan struct{}
	release chan struct{}
}

func (store *concurrentKeyStore) NextTaskKey(ctx context.Context, scope string, prefix string) (string, error) {
	store.ready <- struct{}{}
	<-store.release
	return store.TaskStore.NextTaskKey(ctx, scope, prefix)
}
