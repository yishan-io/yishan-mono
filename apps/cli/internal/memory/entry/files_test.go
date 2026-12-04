package entry

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestSaveAndLoad(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "memory")
	e := validEntry("squash-merge")
	if err := Save(dir, e); err != nil {
		t.Fatal(err)
	}
	loaded, err := Load(dir, e.Slug)
	if err != nil || loaded != e {
		t.Fatalf("Load = %+v, %v", loaded, err)
	}
	e.Updated, e.Body = "2026-12-05", "Rebase open PRs after a squash merge."
	if err := Save(dir, e); err != nil {
		t.Fatal(err)
	}
	if loaded, _ := Load(dir, e.Slug); loaded.Body != e.Body {
		t.Fatalf("Load after replace = %+v", loaded)
	}
	assertOnlyFiles(t, dir, "squash-merge.md")
}

func TestSave_RejectsInvalidEntryWithoutWriting(t *testing.T) {
	dir := t.TempDir()
	e := validEntry("squash-merge")
	e.Body = ""
	if err := Save(dir, e); !errors.Is(err, ErrInvalid) {
		t.Fatalf("Save = %v, want ErrInvalid", err)
	}
	assertOnlyFiles(t, dir)
}

func TestLoadAndRemove_ReportMissingEntries(t *testing.T) {
	dir := t.TempDir()
	if _, err := Load(dir, "absent"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Load = %v, want ErrNotFound", err)
	}
	if err := Remove(dir, "absent"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Remove = %v, want ErrNotFound", err)
	}
	if err := Save(dir, validEntry("present")); err != nil {
		t.Fatal(err)
	}
	if err := Remove(dir, "present"); err != nil {
		t.Fatal(err)
	}
	assertOnlyFiles(t, dir)
}

func TestLoadAndSave_RefuseSymlinks(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlinks need extra privileges on Windows")
	}
	dir, outside := t.TempDir(), filepath.Join(t.TempDir(), "outside.md")
	data, _ := validEntry("linked").Marshal()
	if err := os.WriteFile(outside, data, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, Path(dir, "linked")); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(dir, "linked"); !errors.Is(err, ErrInvalid) {
		t.Fatalf("Load = %v, want ErrInvalid", err)
	}
	if err := Save(dir, validEntry("linked")); !errors.Is(err, ErrInvalid) {
		t.Fatalf("Save = %v, want ErrInvalid", err)
	}
}

func TestLoadAll_SkipsNonEntriesAndReportsBrokenFiles(t *testing.T) {
	dir := t.TempDir()
	for _, slug := range []string{"b-rule", "a-rule"} {
		if err := Save(dir, validEntry(slug)); err != nil {
			t.Fatal(err)
		}
	}
	files := map[string]string{
		IndexFileName: "# index", ".a-rule.md-1.tmp": "partial", "notes.txt": "text",
		"broken.md": "no frontmatter", "Bad Name.md": "---\n---\n",
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	entries, problems := LoadAll(dir)
	if len(entries) != 2 || entries[0].Slug != "a-rule" || entries[1].Slug != "b-rule" {
		t.Fatalf("LoadAll entries = %+v", entries)
	}
	if len(problems) != 2 {
		t.Fatalf("LoadAll problems = %v, want broken.md and Bad Name.md", problems)
	}
	if entries, problems := LoadAll(filepath.Join(dir, "absent")); entries != nil || problems != nil {
		t.Fatalf("LoadAll(missing) = %v, %v", entries, problems)
	}
}

func assertOnlyFiles(t *testing.T, dir string, want ...string) {
	t.Helper()
	items, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, item := range items {
		names = append(names, item.Name())
	}
	if len(names) != len(want) {
		t.Fatalf("files in %s = %v, want %v", dir, names, want)
	}
	for i := range want {
		if names[i] != want[i] {
			t.Fatalf("files in %s = %v, want %v", dir, names, want)
		}
	}
}
