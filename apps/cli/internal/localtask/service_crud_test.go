package localtask_test

import (
	"context"
	"errors"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
)

func TestService_GetReturnsTaskAndNotFound(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Get task")
	service := domain.NewService(deps)
	gotValue, err := service.Get(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil || gotValue.ID != task.ID {
		t.Fatalf("Get = %#v, %v", gotValue, err)
	}
	_, err = service.Get(context.Background(), domain.IDParams{ID: "missing"})
	if !errors.Is(err, domain.ErrTaskNotFound) {
		t.Fatalf("Get missing error = %v", err)
	}
}

func TestService_ListFiltersAndRejectsInvalidStatus(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	createServiceTask(t, repository, "List task")
	status := domain.StatusProgressing
	service := domain.NewService(deps)
	listedValue, err := service.List(context.Background(), domain.ListParams{Status: []domain.Status{status}})
	if err != nil || len(listedValue) != 1 {
		t.Fatalf("List = %#v, %v", listedValue, err)
	}
	invalid := domain.Status("unknown")
	_, err = service.List(context.Background(), domain.ListParams{Status: []domain.Status{invalid}})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("List invalid status error = %v", err)
	}
	repeated := []domain.Status{status, status, status, status, status}
	if listed, err := service.List(context.Background(), domain.ListParams{Status: repeated}); err != nil ||
		len(listed) != 1 {
		t.Fatalf("List repeated status = %#v, %v; want one task", listed, err)
	}
}

func TestService_UpdateReturnsNotFoundAndRejectsInvalidUpdate(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	title := "Updated"
	service := domain.NewService(deps)
	_, err := service.Update(context.Background(), domain.UpdateParams{ID: "missing", Title: &title})
	if !errors.Is(err, domain.ErrTaskNotFound) {
		t.Fatalf("Update missing error = %v", err)
	}
	emptyTitle := "  "
	_, err = service.Update(context.Background(), domain.UpdateParams{ID: "task", Title: &emptyTitle})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Update invalid error = %v", err)
	}
}

func TestService_SearchReturnsMatchesAndRejectsBlankQuery(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Searchable task")
	service := domain.NewService(deps)
	resultsValue, err := service.Search(context.Background(), domain.SearchParams{Query: "Searchable"})
	if err != nil || len(resultsValue) != 1 {
		t.Fatalf("Search = %#v, %v", resultsValue, err)
	}
	if resultsValue[0].ID != task.ID {
		t.Fatalf("Search result = %#v", resultsValue)
	}
	_, err = service.Search(context.Background(), domain.SearchParams{Query: "  "})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Search blank error = %v", err)
	}
}
