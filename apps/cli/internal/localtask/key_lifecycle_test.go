package localtask_test

import (
	"context"
	"errors"
	"fmt"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
)

func TestService_CreateReservesPersonalAndProjectKeys(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	allocator := &recordingKeyAllocator{}
	deps.KeyAllocator = allocator
	service := domain.NewService(deps)
	personal := createTaskWithKey(t, service, domain.LocalTaskCreateParams{Title: "Personal"})
	projectID, organizationID := "project-1", "org-1"
	project := createTaskWithKey(
		t,
		service,
		domain.LocalTaskCreateParams{Title: "Project", ProjectID: &projectID, OrganizationID: &organizationID},
	)
	if personal.TaskKey == nil || project.TaskKey == nil {
		t.Fatalf("created keys = %#v, %#v", personal.TaskKey, project.TaskKey)
	}
	if len(allocator.requests) != 2 || allocator.requests[0].ProjectID != nil ||
		*allocator.requests[1].ProjectID != projectID {
		t.Fatalf("allocation requests = %#v", allocator.requests)
	}
}

func TestService_CreateRetriesStableRemoteReservationAfterLocalWriteFailure(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	allocator := &recordingKeyAllocator{}
	deps.KeyAllocator = allocator
	deps.Repository = &failingCreateRepository{Repository: repository, failures: 1}
	request := domain.LocalTaskCreateParams{ID: "d1f47ed0-8035-452e-9419-6bff5ea1c635", Title: "Retry me"}

	service := domain.NewService(deps)
	if _, err := service.Create(context.Background(), request); err == nil {
		t.Fatal("expected local task create failure")
	}
	createdValue, err := service.Create(context.Background(), request)
	if err != nil {
		t.Fatalf("retry create: %v", err)
	}
	created := createdValue
	if created.ID != request.ID {
		t.Fatalf("created task ID = %q, want %q", created.ID, request.ID)
	}
	assertTaskKey(t, repository, request.ID, "TASK-"+request.ID)
	if len(allocator.requests) != 2 || allocator.requests[0].TaskID != request.ID ||
		allocator.requests[1].TaskID != request.ID {
		t.Fatalf("allocation retries = %#v", allocator.requests)
	}
}

func TestService_CreateReturnsExistingTaskForRetry(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	allocator := &recordingKeyAllocator{}
	deps.KeyAllocator = allocator
	request := domain.LocalTaskCreateParams{ID: "d8a6e245-651a-4650-836e-c80bdf75e90a", Title: "Retry me"}

	service := domain.NewService(deps)
	firstValue, err := service.Create(context.Background(), request)
	if err != nil {
		t.Fatalf("first create: %v", err)
	}
	secondValue, err := service.Create(context.Background(), request)
	if err != nil {
		t.Fatalf("retry create: %v", err)
	}
	if firstValue.ID != secondValue.ID || len(allocator.requests) != 1 {
		t.Fatalf("create retries = %#v, allocations = %#v", secondValue, allocator.requests)
	}
}

func TestService_CreateDoesNotPersistTaskWhenAllocationFails(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	deps.KeyAllocator = &recordingKeyAllocator{err: errors.New("offline")}
	service := domain.NewService(deps)
	_, err := service.Create(context.Background(), domain.LocalTaskCreateParams{Title: "Offline"})
	var allocationErr *domain.KeyAllocationError
	if !errors.As(err, &allocationErr) || !errors.Is(err, deps.KeyAllocator.(*recordingKeyAllocator).err) {
		t.Fatalf("Create error = %v, want actionable allocation error", err)
	}
	tasks, err := repository.List(context.Background(), domain.TaskFilter{})
	if err != nil || len(tasks) != 0 {
		t.Fatalf("persisted tasks = %#v, %v; want none", tasks, err)
	}
}

type recordingKeyAllocator struct {
	requests []domain.KeyAllocationRequest
	err      error
}

func (allocator *recordingKeyAllocator) AllocateTaskKey(
	_ context.Context,
	request domain.KeyAllocationRequest,
) (string, error) {
	allocator.requests = append(allocator.requests, request)
	if allocator.err != nil {
		return "", allocator.err
	}
	return fmt.Sprintf("TASK-%s", request.TaskID), nil
}

func createTaskWithKey(t *testing.T, service *domain.Service, request domain.LocalTaskCreateParams) domain.Task {
	t.Helper()
	created, err := service.Create(context.Background(), request)
	if err != nil {
		t.Fatalf("create task: %v", err)
	}
	return created
}

func assertTaskKey(t *testing.T, repository domain.Repository, taskID string, wantKey string) {
	t.Helper()
	task, err := repository.Get(context.Background(), taskID)
	if err != nil || task.TaskKey == nil || *task.TaskKey != wantKey {
		t.Fatalf("task key = %#v, %v; want %q", task, err, wantKey)
	}
}

func TestService_KeySurvivesGetListSearchAndUpdate(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	created := createTaskWithKey(t, service, domain.LocalTaskCreateParams{Title: "Keyed searchable"})
	newTitle := "Keyed updated"
	updatedValue, err := service.Update(
		context.Background(),
		domain.LocalTaskUpdateParams{ID: created.ID, Title: &newTitle},
	)
	if err != nil {
		t.Fatalf("update task: %v", err)
	}
	listedValue, err := service.List(context.Background(), domain.LocalTaskListParams{})
	if err != nil {
		t.Fatalf("list tasks: %v", err)
	}
	searchedValue, err := service.Search(context.Background(), domain.LocalTaskSearchParams{Query: "updated"})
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

type failingCreateRepository struct {
	domain.Repository
	failures int
}

func (repository *failingCreateRepository) Create(ctx context.Context, task domain.Task) (domain.Task, error) {
	if repository.failures > 0 {
		repository.failures--
		return domain.Task{}, errors.New("local create failed")
	}
	return repository.Repository.Create(ctx, task)
}

func TestService_CreateReturnsExistingTaskWhenConcurrentCreatesShareID(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	allocator := &concurrentKeyAllocator{ready: make(chan struct{}), release: make(chan struct{})}
	deps.KeyAllocator = allocator
	request := domain.LocalTaskCreateParams{ID: "b51bcecd-87d0-4dea-a4dc-725ae5fe1d38", Title: "Concurrent"}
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

type concurrentKeyAllocator struct {
	ready   chan struct{}
	release chan struct{}
}

func (allocator *concurrentKeyAllocator) AllocateTaskKey(
	_ context.Context,
	request domain.KeyAllocationRequest,
) (string, error) {
	allocator.ready <- struct{}{}
	<-allocator.release
	return "TASK-" + request.TaskID, nil
}
