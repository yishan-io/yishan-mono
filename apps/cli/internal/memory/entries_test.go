package memory

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory/entry"
)

var (
	userOrigin    = Origin{Actor: ActorUser}
	userTarget    = Target{Scope: ScopeUser}
	orgTarget     = Target{Scope: ScopeOrg, OrgID: "o1"}
	projectTarget = Target{Scope: ScopeProject, ProjectID: "p1"}
)

func saveRequest(target Target, title string) SaveRequest {
	return SaveRequest{
		Origin: userOrigin, Target: target, Type: entry.TypeDecision, Title: title,
		Body: "  " + title + " body.\n", Source: "user",
	}
}

func TestSave_CreatesEntriesInEachScope(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	wantDirs := map[Scope]string{
		ScopeUser:    filepath.Join(f.home, "memory"),
		ScopeOrg:     filepath.Join(f.home, "orgs", "o1", "memory"),
		ScopeProject: filepath.Join(f.contextRoot, "memory"),
	}
	for _, target := range []Target{userTarget, orgTarget, projectTarget} {
		saved, err := f.svc.Save(ctx, saveRequest(target, "Squash merge on main"))
		if err != nil {
			t.Fatalf("Save(%s): %v", target.Scope, err)
		}
		if saved.Slug != "squash-merge-on-main" || saved.Created != "2026-12-04" || saved.Body !=
			"Squash merge on main body." || saved.Status != entry.StatusActive {
			t.Fatalf("Save(%s) = %+v", target.Scope, saved)
		}
		dir := wantDirs[target.Scope]
		if _, err := entry.Load(dir, saved.Slug); err != nil {
			t.Fatalf("entry file in %s: %v", dir, err)
		}
		index, err := os.ReadFile(filepath.Join(dir, entry.IndexFileName))
		if err != nil || !strings.Contains(string(index), "(squash-merge-on-main.md)") {
			t.Fatalf("INDEX.md in %s = %q, %v", dir, index, err)
		}
	}
}

func TestSave_NamesNewEntriesUniquelyAndUpdatesBySlug(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	first, _ := f.svc.Save(ctx, saveRequest(userTarget, "Reply in Chinese"))
	second, err := f.svc.Save(ctx, saveRequest(userTarget, "Reply in Chinese"))
	if err != nil || second.Slug != "reply-in-chinese-2" {
		t.Fatalf("second Save = %+v, %v", second, err)
	}

	f.today = f.today.Add(48 * time.Hour)
	update := saveRequest(userTarget, "Reply in the user's language")
	update.Slug, update.Pinned = first.Slug, true
	updated, err := f.svc.Save(ctx, update)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Slug != first.Slug || updated.Created != "2026-12-04" || updated.Updated != "2026-12-06" ||
		!updated.Pinned || updated.Title != "Reply in the user's language" {
		t.Fatalf("update = %+v", updated)
	}

	named := saveRequest(userTarget, "Chosen name")
	named.Slug = "my-own-slug"
	if saved, err := f.svc.Save(ctx, named); err != nil || saved.Slug != "my-own-slug" {
		t.Fatalf("Save with a new slug = %+v, %v", saved, err)
	}
	bad := saveRequest(userTarget, "")
	if _, err := f.svc.Save(ctx, bad); !errors.Is(err, entry.ErrInvalid) {
		t.Fatalf("Save without a title = %v, want ErrInvalid", err)
	}
}

func TestSupersedeListAndDelete(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	old, _ := f.svc.Save(ctx, saveRequest(projectTarget, "Merge commits on main"))
	replacement, err := f.svc.Save(ctx, saveRequest(projectTarget, "Squash merge on main"))
	if err != nil {
		t.Fatal(err)
	}

	if _, err = f.svc.Supersede(ctx, userOrigin, projectTarget, old.Slug, old.Slug); !errors.Is(err, ErrSupersede) {
		t.Fatalf("Supersede by itself = %v, want ErrSupersede", err)
	}
	_, err = f.svc.Supersede(ctx, userOrigin, projectTarget, old.Slug, "absent")
	if !errors.Is(err, entry.ErrNotFound) {
		t.Fatalf("Supersede by a missing entry = %v, want ErrNotFound", err)
	}
	superseded, err := f.svc.Supersede(ctx, userOrigin, projectTarget, old.Slug, replacement.Slug)
	if err != nil || superseded.Status != entry.StatusSuperseded || superseded.SupersededBy != replacement.Slug {
		t.Fatalf("Supersede = %+v, %v", superseded, err)
	}
	_, err = f.svc.Supersede(ctx, userOrigin, projectTarget, replacement.Slug, old.Slug)
	if !errors.Is(err, ErrSupersede) {
		t.Fatalf("Supersede by a superseded entry = %v, want ErrSupersede", err)
	}

	active, _ := f.svc.List(ctx, projectTarget, false)
	all, _ := f.svc.List(ctx, projectTarget, true)
	if len(active) != 1 || active[0].Slug != replacement.Slug || len(all) != 2 {
		t.Fatalf("List = %v / %v", active, all)
	}

	if err := f.svc.Delete(ctx, userOrigin, projectTarget, replacement.Slug); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.Get(ctx, projectTarget, replacement.Slug); !errors.Is(err, entry.ErrNotFound) {
		t.Fatalf("Get after Delete = %v, want ErrNotFound", err)
	}
	if err := f.svc.Delete(ctx, userOrigin, projectTarget, replacement.Slug); !errors.Is(err, entry.ErrNotFound) {
		t.Fatalf("second Delete = %v, want ErrNotFound", err)
	}
}

func TestEntryDir_RejectsBadTargets(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	cases := map[string]struct {
		target Target
		want   error
	}{
		"unknown scope":      {Target{Scope: "team"}, ErrInvalidTarget},
		"org without id":     {Target{Scope: ScopeOrg}, ErrInvalidTarget},
		"org path escape":    {Target{Scope: ScopeOrg, OrgID: "../x"}, ErrInvalidTarget},
		"project without id": {Target{Scope: ScopeProject}, ErrInvalidTarget},
		"unknown project":    {Target{Scope: ScopeProject, ProjectID: "nope"}, ErrInvalidTarget},
		"no context root":    {Target{Scope: ScopeProject, ProjectID: "bare"}, ErrNoContextRoot},
	}
	for name, tc := range cases {
		if _, err := f.svc.List(ctx, tc.target, false); !errors.Is(err, tc.want) {
			t.Errorf("%s: List = %v, want %v", name, err, tc.want)
		}
	}

	homeless, err := NewService(Deps{DBPath: filepath.Join(t.TempDir(), "memory.db")})
	if err != nil {
		t.Fatal(err)
	}
	defer homeless.Close()
	if _, err := homeless.List(ctx, userTarget, false); !errors.Is(err, ErrScopeUnavailable) {
		t.Fatalf("List without a home = %v, want ErrScopeUnavailable", err)
	}
}
