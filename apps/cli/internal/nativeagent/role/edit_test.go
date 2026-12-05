package role

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

const mineContent = "---\nname: mine\ndescription: My role.\n---\nDo it.\n"

func TestSave_CreatesEditsAndRemovesAUserRole(t *testing.T) {
	catalog := Catalog{UserDir: filepath.Join(t.TempDir(), "agents")}
	if err := catalog.Save("mine", mineContent, true, nil); err != nil {
		t.Fatal(err)
	}
	if err := catalog.Save("mine", mineContent, true, nil); !errors.Is(err, ErrExists) {
		t.Fatalf("creating it again = %v", err)
	}
	stale := "something else"
	edited := mineContent + "Carefully.\n"
	if err := catalog.Save("mine", edited, false, &stale); !errors.Is(err, ErrStale) {
		t.Fatalf("saving over a change = %v", err)
	}
	original := mineContent
	if err := catalog.Save("mine", edited, false, &original); err != nil {
		t.Fatal(err)
	}
	if got, err := catalog.Get("mine"); err != nil || got.Prompt != "Do it.\nCarefully." {
		t.Fatalf("Get = %+v, %v", got, err)
	}
	if err := catalog.Remove("mine"); err != nil {
		t.Fatal(err)
	}
	if _, err := catalog.Definition("mine"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("after removing it = %v", err)
	}
}

func TestSave_OverridesAndRestoresABuiltinRole(t *testing.T) {
	catalog := Catalog{UserDir: filepath.Join(t.TempDir(), "agents")}
	builtin, err := catalog.Definition("explore")
	if err != nil || builtin.Source != SourceBuiltin || builtin.Overrides {
		t.Fatalf("built-in = %+v, %v", builtin, err)
	}
	if err := catalog.Remove("explore"); !errors.Is(err, ErrBuiltin) {
		t.Fatalf("removing a built-in role = %v", err)
	}
	disabled := "---\nname: explore\ndescription: Off.\ndisabled: true\n---\nLook.\n"
	if err := catalog.Save("explore", disabled, false, &builtin.Content); err != nil {
		t.Fatal(err)
	}
	if over, err := catalog.Definition("explore"); err != nil || over.Source != SourceUser || !over.Overrides {
		t.Fatalf("override = %+v, %v", over, err)
	}
	if _, err := catalog.Get("explore"); !errors.Is(err, ErrDisabled) {
		t.Fatalf("Get of the disabled override = %v", err)
	}

	if err := catalog.Remove("explore"); err != nil {
		t.Fatal(err)
	}
	if got, err := catalog.Get("explore"); err != nil || got.Source != SourceBuiltin {
		t.Fatalf("restored = %+v, %v", got, err)
	}
}

func TestSave_RefusesWhatDoesNotLoad(t *testing.T) {
	catalog := Catalog{UserDir: t.TempDir()}
	var invalid *InvalidError
	misnamed := "---\nname: other\ndescription: x\n---\nDo.\n"
	if err := catalog.Save("mine", misnamed, true, nil); !errors.As(err, &invalid) {
		t.Fatalf("a name that is not the file's = %v", err)
	}
	if err := catalog.Save("mine", "no frontmatter", true, nil); !errors.As(err, &invalid) {
		t.Fatalf("no frontmatter = %v", err)
	}
	if err := catalog.Save("../x", mineContent, true, nil); !errors.Is(err, ErrInvalidName) {
		t.Fatalf("a path for a name = %v", err)
	}
	if entries, _ := os.ReadDir(catalog.UserDir); len(entries) != 0 {
		t.Fatalf("files written: %v", entries)
	}
}

func TestDefinition_ReturnsABrokenUserFileToFix(t *testing.T) {
	dir := t.TempDir()
	writeRole(t, dir, "broken.md", "no frontmatter")
	got, err := Catalog{UserDir: dir}.Definition("broken")
	if err != nil || got.Content != "no frontmatter" || got.Source != SourceUser {
		t.Fatalf("Definition = %+v, %v", got, err)
	}
}
