package localtask

import (
	"context"
	"errors"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
)

func TestService_RequiredIdentifiersReturnDomainValidationErrors(t *testing.T) {
	service, _, _ := newTestService(t)
	tests := []struct {
		name string
		call func() error
	}{
		{
			"get task",
			func() error { _, err := service.Get(context.Background(), domain.LocalTaskIDParams{}); return err },
		},
		{
			"update task",
			func() error {
				_, err := service.Update(context.Background(), domain.LocalTaskUpdateParams{})
				return err
			},
		},
		{"unlink workspace", func() error {
			_, err := service.UnlinkWorkspace(context.Background(), domain.LocalTaskLinkIDParams{})
			return err
		}},
		{"list workspace links", func() error {
			_, err := service.ListWorkspaceLinks(context.Background(), domain.LocalTaskWorkspaceIDParams{})
			return err
		}},
		{"list task links", func() error {
			_, err := service.ListTaskLinks(context.Background(), domain.LocalTaskIDParams{})
			return err
		}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if err := test.call(); !errors.Is(err, domain.ErrInvalidTask) {
				t.Fatalf("error = %v, want invalid task", err)
			}
		})
	}
}

func TestService_ListRejectsInvalidPriorityAndWorkspaceFilters(t *testing.T) {
	service, _, _ := newTestService(t)
	invalidPriority := domain.Priority("urgent")
	_, err := service.List(context.Background(), domain.LocalTaskListParams{Priority: &invalidPriority})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("invalid priority error = %v", err)
	}
	blankWorkspaceID := "  "
	_, err = service.List(context.Background(), domain.LocalTaskListParams{WorkspaceID: &blankWorkspaceID})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("blank workspace error = %v", err)
	}
	missingWorkspaceID := "missing"
	_, err = service.List(context.Background(), domain.LocalTaskListParams{WorkspaceID: &missingWorkspaceID})
	assertWorkspaceNotFound(t, err)
}

func TestService_ListAndSearchRejectInvalidTagFilters(t *testing.T) {
	service, _, _ := newTestService(t)
	invalidTags := []string{" "}
	if _, err := service.List(
		context.Background(),
		domain.LocalTaskListParams{Tags: invalidTags},
	); !errors.Is(
		err,
		domain.ErrInvalidTask,
	) {
		t.Fatalf("List invalid tags error = %v", err)
	}
	if _, err := service.Search(context.Background(), domain.LocalTaskSearchParams{
		Query: "task", LocalTaskListParams: domain.LocalTaskListParams{Tags: invalidTags},
	}); !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Search invalid tags error = %v", err)
	}
}
