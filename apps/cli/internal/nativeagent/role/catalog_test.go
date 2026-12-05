package role

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// ysTools are tool names a Yishan agent session can hold: PiG's built-ins and
// the agent's own extensions the built-in roles use.
var ysTools = []string{
	"read", "bash", "edit", "write", "grep", "find", "ls",
	"task_read", "lsp_diagnostics", "lsp_fix", "web_fetch",
}

func writeRole(t *testing.T, dir, file, content string) string {
	t.Helper()
	path := filepath.Join(dir, file)
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func names(roles []Role) []string {
	out := make([]string, 0, len(roles))
	for _, role := range roles {
		out = append(out, role.Name)
	}
	return out
}

func TestList_BuiltinRolesLoadCleanlyWithYishanToolNames(t *testing.T) {
	listing, err := Catalog{}.List()
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"builder", "code-reviewer", "explore", "general", "plan-reviewer"}
	if got := names(listing.Roles); !slices.Equal(got, want) {
		t.Fatalf("roles = %v, want %v", got, want)
	}
	for _, role := range listing.Roles {
		if role.Source != SourceBuiltin || role.Path != "" || len(role.Warnings) > 0 {
			t.Errorf("%s: source %q, path %q, warnings %v", role.Name, role.Source, role.Path, role.Warnings)
		}
		if unknown := role.UnknownTools(ysTools); len(unknown) > 0 {
			t.Errorf("%s: tools %v are not Yishan agent tools", role.Name, unknown)
		}
	}
}

func TestList_BuiltinAccess(t *testing.T) {
	listing, err := Catalog{}.List()
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]Access{
		"builder": AccessWrite, "code-reviewer": AccessRead, "explore": AccessRead,
		"general": AccessWrite, "plan-reviewer": AccessRead,
	}
	for _, role := range listing.Roles {
		if got := role.EffectiveAccess(); got != want[role.Name] {
			t.Errorf("%s: access %q, want %q", role.Name, got, want[role.Name])
		}
	}
}

func TestList_UserRoleReplacesBuiltinAndAddsNew(t *testing.T) {
	dir := t.TempDir()
	explore := writeRole(t, dir, "explore.md", "---\nname: explore\ndescription: mine\n---\nMy explore.\n")
	writeRole(t, dir, "tester.md", "---\nname: tester\ndescription: runs tests\n---\nRun tests.\n")
	writeRole(t, dir, "notes.txt", "not a role")
	writeRole(t, dir, ".draft.md", "---\nname: .draft\n---\n")
	if err := os.Mkdir(filepath.Join(dir, "sub.md"), 0o755); err != nil {
		t.Fatal(err)
	}

	listing, err := Catalog{UserDir: dir}.List()
	if err != nil {
		t.Fatal(err)
	}
	if len(listing.Problems) > 0 {
		t.Fatalf("problems = %v", listing.Problems)
	}
	want := []string{"builder", "code-reviewer", "explore", "general", "plan-reviewer", "tester"}
	if got := names(listing.Roles); !slices.Equal(got, want) {
		t.Fatalf("roles = %v, want %v", got, want)
	}
	byName := map[string]Role{}
	for _, role := range listing.Roles {
		byName[role.Name] = role
	}
	if got := byName["explore"]; got.Source != SourceUser || !got.Overrides || got.Path != explore ||
		got.Description != "mine" {
		t.Fatalf("explore = %+v", got)
	}
	if got := byName["tester"]; got.Source != SourceUser || got.Overrides {
		t.Fatalf("tester = %+v", got)
	}
}

func TestList_BrokenUserFileIsReportedAndBuiltinStays(t *testing.T) {
	dir := t.TempDir()
	broken := writeRole(t, dir, "explore.md", "---\nname: explore\n---\nno description\n")
	misnamed := writeRole(t, dir, "helper.md", "---\nname: assistant\ndescription: d\n---\nbody\n")

	listing, err := Catalog{UserDir: dir}.List()
	if err != nil {
		t.Fatal(err)
	}
	var paths []string
	for _, problem := range listing.Problems {
		paths = append(paths, problem.Path)
	}
	slices.Sort(paths)
	if !slices.Equal(paths, []string{broken, misnamed}) {
		t.Fatalf("problem paths = %v", paths)
	}
	index := slices.IndexFunc(listing.Roles, func(role Role) bool { return role.Name == "explore" })
	if index < 0 || listing.Roles[index].Source != SourceBuiltin {
		t.Fatalf("explore should stay built-in: %v", names(listing.Roles))
	}
}

func TestList_MissingUserDirHasOnlyBuiltins(t *testing.T) {
	listing, err := Catalog{UserDir: filepath.Join(t.TempDir(), "absent")}.List()
	if err != nil {
		t.Fatal(err)
	}
	if len(listing.Roles) != 5 || len(listing.Problems) != 0 {
		t.Fatalf("listing = %v, %v", names(listing.Roles), listing.Problems)
	}
}

func TestGet(t *testing.T) {
	dir := t.TempDir()
	writeRole(t, dir, "general.md", "---\nname: general\ndescription: off\ndisabled: true\n---\nbody\n")
	writeRole(t, dir, "explore.md", "---\nname: explore\n---\nbroken\n")
	catalog := Catalog{UserDir: dir}

	if role, err := catalog.Get("builder"); err != nil || role.Source != SourceBuiltin {
		t.Fatalf("Get(builder) = %+v, %v", role, err)
	}
	if _, err := catalog.Get("missing"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Get(missing) err = %v, want ErrNotFound", err)
	}
	if _, err := catalog.Get("general"); !errors.Is(err, ErrDisabled) {
		t.Fatalf("Get(general) err = %v, want ErrDisabled", err)
	}
	var invalid *InvalidError
	if _, err := catalog.Get("explore"); !errors.As(err, &invalid) || invalid.Field != "description" {
		t.Fatalf("Get(explore) err = %v, want the broken user file's error", err)
	}
}
