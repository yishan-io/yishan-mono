package localtask_test

import (
	"context"
	"errors"
	"testing"
	domain "yishan/apps/cli/internal/localtask"
)

func TestService_MutatesStableTagIDsAndReportsMerges(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	firstValue, err := service.CreateTag(context.Background(), domain.CreateTagParams{Name: "First"})
	if err != nil {
		t.Fatalf("CreateTag first: %v", err)
	}
	first := firstValue
	secondValue, err := service.CreateTag(context.Background(), domain.CreateTagParams{Name: "Second"})
	if err != nil {
		t.Fatalf("CreateTag second: %v", err)
	}
	second := secondValue

	renamedValue, err := service.RenameTag(
		context.Background(),
		domain.RenameTagParams{ID: second.ID, Name: "First"},
	)
	if err != nil {
		t.Fatalf("RenameTag merge: %v", err)
	}
	renamed := renamedValue
	if renamed.Tag.ID != first.ID || renamed.RemovedTagID == nil || *renamed.RemovedTagID != second.ID {
		t.Fatalf("RenameTag response = %#v", renamed)
	}

	deletedValue, err := service.DeleteTag(context.Background(), domain.DeleteTagParams{ID: first.ID})
	if err != nil {
		t.Fatalf("DeleteTag: %v", err)
	}
	if deleted := deletedValue; deleted.DeletedTagID != first.ID {
		t.Fatalf("DeleteTag response = %#v", deleted)
	}
	if _, err := service.DeleteTag(
		context.Background(),
		domain.DeleteTagParams{ID: second.ID},
	); !errors.Is(
		err,
		domain.ErrTagNotFound,
	) {
		t.Fatalf("DeleteTag stale ID error = %v, want tag not found", err)
	}
	if _, err := service.RenameTag(
		context.Background(),
		domain.RenameTagParams{ID: second.ID, Name: "Renamed"},
	); !errors.Is(
		err,
		domain.ErrTagNotFound,
	) {
		t.Fatalf("RenameTag stale ID error = %v, want tag not found", err)
	}
	blue := "#3B82F6"
	if _, err := service.UpdateTagColor(
		context.Background(),
		domain.UpdateTagColorParams{ID: second.ID, Color: &blue},
	); !errors.Is(
		err,
		domain.ErrTagNotFound,
	) {
		t.Fatalf("UpdateTagColor stale ID error = %v, want tag not found", err)
	}
}

func TestService_TagMutationsRejectInvalidParameters(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	if _, err := service.CreateTag(
		context.Background(),
		domain.CreateTagParams{Name: " "},
	); !errors.Is(
		err,
		domain.ErrInvalidTask,
	) {
		t.Fatalf("CreateTag invalid name error = %v, want invalid task", err)
	}
	for _, id := range []string{""} {
		if _, err := service.RenameTag(
			context.Background(),
			domain.RenameTagParams{ID: id, Name: "Name"},
		); !errors.Is(
			err,
			domain.ErrInvalidTag,
		) {
			t.Fatalf("RenameTag invalid ID %q error = %v, want invalid tag", id, err)
		}
		if _, err := service.DeleteTag(
			context.Background(),
			domain.DeleteTagParams{ID: id},
		); !errors.Is(
			err,
			domain.ErrInvalidTag,
		) {
			t.Fatalf("DeleteTag invalid ID %q error = %v, want invalid tag", id, err)
		}
		blue := "#3B82F6"
		if _, err := service.UpdateTagColor(
			context.Background(),
			domain.UpdateTagColorParams{ID: id, Color: &blue},
		); !errors.Is(
			err,
			domain.ErrInvalidTag,
		) {
			t.Fatalf("UpdateTagColor invalid ID %q error = %v, want invalid tag", id, err)
		}
	}
}

func TestService_UpdateTagColorRejectsMixedSelectors(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	blue := "#3B82F6"

	service := domain.NewService(deps)
	_, err := service.UpdateTagColor(context.Background(), domain.UpdateTagColorParams{
		ID: "tag-1", Tag: "stale", Color: &blue,
	})
	if !errors.Is(err, domain.ErrInvalidTag) {
		t.Fatalf("UpdateTagColor error = %v, want invalid tag", err)
	}
}
