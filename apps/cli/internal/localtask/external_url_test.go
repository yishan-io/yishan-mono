package localtask_test

import (
	"context"
	"errors"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
)

func TestValidateExternalURL(t *testing.T) {
	for _, valid := range []string{
		"https://linear.app/acme/issue/ENG-1", "http://jira.local/browse/A-1", "https://github.com/a/b/issues/2",
	} {
		if err := domain.ValidateExternalURL(valid); err != nil {
			t.Errorf("ValidateExternalURL(%q) = %v", valid, err)
		}
	}
	for _, invalid := range []string{
		"", "linear.app/x", "javascript:alert(1)", "file:///etc/passwd", "https://", "ftp://h/x",
	} {
		if err := domain.ValidateExternalURL(invalid); !errors.Is(err, domain.ErrInvalidTask) {
			t.Errorf("ValidateExternalURL(%q) = %v, want ErrInvalidTask", invalid, err)
		}
	}
}

func TestService_ExternalURLCreateUpdateAndClear(t *testing.T) {
	ctx := context.Background()
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	link := "https://linear.app/acme/issue/ENG-1"
	created, err := service.Create(ctx, domain.CreateParams{Title: "Linked", ExternalURL: "  " + link + " "})
	if err != nil || created.ExternalURL == nil || *created.ExternalURL != link {
		t.Fatalf("Create = %#v, %v", created, err)
	}
	if _, err := service.Create(ctx, domain.CreateParams{Title: "Bad", ExternalURL: "file:///x"}); !errors.Is(
		err, domain.ErrInvalidTask) {
		t.Fatalf("Create invalid error = %v", err)
	}
	bad := "javascript:alert(1)"
	if _, err := service.Update(ctx, domain.UpdateParams{ID: created.ID, ExternalURL: &bad}); !errors.Is(
		err, domain.ErrInvalidTask) {
		t.Fatalf("Update invalid error = %v", err)
	}
	other := "https://github.com/acme/app/issues/7"
	updated, err := service.Update(ctx, domain.UpdateParams{ID: created.ID, ExternalURL: &other})
	if err != nil || updated.ExternalURL == nil || *updated.ExternalURL != other {
		t.Fatalf("Update = %#v, %v", updated, err)
	}
	blank := " "
	cleared, err := service.Update(ctx, domain.UpdateParams{ID: created.ID, ExternalURL: &blank})
	if err != nil || cleared.ExternalURL != nil {
		t.Fatalf("Update clear = %#v, %v", cleared, err)
	}
	plain, err := service.Create(ctx, domain.CreateParams{Title: "Plain"})
	if err != nil || plain.ExternalURL != nil {
		t.Fatalf("Create without link = %#v, %v", plain, err)
	}
}
