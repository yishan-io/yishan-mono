package localtask_test

import (
	"context"
	"errors"
	"slices"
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

func TestService_MapsTagsAndListsSuggestions(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	createdValue, err := service.Create(context.Background(), domain.CreateParams{
		Title: "Tagged", Tags: []string{"  First  ", "second"},
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	created := createdValue
	if got, want := created.Tags, []string{"First", "second"}; !slices.Equal(got, want) {
		t.Fatalf("created tags = %#v, want %#v", got, want)
	}
	listedValue, err := service.List(context.Background(), domain.ListParams{Tags: []string{" second "}})
	if err != nil || len(listedValue) != 1 {
		t.Fatalf("List tags = %#v, %v", listedValue, err)
	}
	searchedValue, err := service.Search(context.Background(), domain.SearchParams{
		Query: "Tagged", ListParams: domain.ListParams{Tags: []string{"First", "second"}},
	})
	if err != nil || len(searchedValue) != 1 {
		t.Fatalf("Search tags = %#v, %v", searchedValue, err)
	}

	cleared := []string{}
	updatedValue, err := service.Update(
		context.Background(),
		domain.UpdateParams{ID: created.ID, Tags: &cleared},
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
	if _, err := service.Create(context.Background(), domain.CreateParams{
		Title: "Tagged", Tags: []string{"  First  "},
	}); err != nil {
		t.Fatalf("Create: %v", err)
	}

	catalogValue, err := deps.TaskStore.ListTags(context.Background())
	if err != nil {
		t.Fatalf("ListTagCatalog: %v", err)
	}
	catalog := catalogValue
	if len(catalog) != 1 || catalog[0].Key != "first" || catalog[0].Name != "First" || catalog[0].Color != nil {
		t.Fatalf("catalog = %#v", catalog)
	}

	blue := "#3B82F6"
	updatedValue, err := service.UpdateTagColor(context.Background(), domain.UpdateTagColorParams{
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
	newTagValue, err := service.UpdateTagColor(context.Background(), domain.UpdateTagColorParams{
		Tag: " Cafe\u0301 ", Color: &hex2,
	})
	if err != nil {
		t.Fatalf("UpdateTagColor new display tag: %v", err)
	}
	newTag := newTagValue
	if newTag.Key != "café" || newTag.Name != "Café" || newTag.Color == nil || *newTag.Color != hex2 {
		t.Fatalf("new display tag catalog entry = %#v", newTag)
	}

	invalid := "magenta"
	_, err = service.UpdateTagColor(
		context.Background(),
		domain.UpdateTagColorParams{Key: "first", Color: &invalid},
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
		domain.CreateParams{Title: "Tagged", TagRefs: []domain.TagRef{{ID: first.ID}}},
	); err != nil {
		t.Fatalf("Create: %v", err)
	}
	listValue, err := service.List(context.Background(), domain.ListParams{TagIDs: []string{first.ID}})
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(listValue) != 1 {
		t.Fatalf("List tag IDs = %#v, want one task", listValue)
	}
	searchValue, err := service.Search(
		context.Background(),
		domain.SearchParams{
			Query:      "Tagged",
			ListParams: domain.ListParams{TagIDs: []string{first.ID}},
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
			_, err := service.List(context.Background(), domain.ListParams{TagIDs: []string{"missing"}})
			return err
		}},
		{"search", func() error {
			_, err := service.Search(context.Background(), domain.SearchParams{
				Query: "Tagged", ListParams: domain.ListParams{TagIDs: []string{first.ID, "missing"}},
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
		domain.CreateParams{Title: "Tag IDs", TagRefs: refs},
	)
	if err != nil {
		t.Fatalf("create with references: %v", err)
	}
	created := createdValue
	if !slices.Equal(created.TagRefs, []domain.TagRef{{ID: first.ID, Name: "First"}}) {
		t.Fatalf("created refs = %#v", created.TagRefs)
	}
	updatedRefs := []domain.TagRef{{ID: second.ID}, {ID: second.ID}}
	updatedValue, err := service.Update(
		context.Background(),
		domain.UpdateParams{ID: created.ID, TagRefs: &updatedRefs},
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
		domain.CreateParams{Title: "Mixed tags", Tags: emptyLegacy, TagRefs: updatedRefs},
	)
	if !errors.Is(err, domain.ErrInvalidTag) {
		t.Fatalf("mixed create error = %v, want invalid tag", err)
	}
	_, err = service.Update(
		context.Background(),
		domain.UpdateParams{ID: created.ID, Tags: &emptyLegacy, TagRefs: &updatedRefs},
	)
	if !errors.Is(err, domain.ErrInvalidTag) {
		t.Fatalf("mixed update error = %v, want invalid tag", err)
	}
}
