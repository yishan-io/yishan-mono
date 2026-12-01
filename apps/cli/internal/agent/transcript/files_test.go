package transcript

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func writeFileAt(t *testing.T, path string, content string, mtime time.Time) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(path, mtime, mtime); err != nil {
		t.Fatal(err)
	}
}

func TestListSessionFilesFiltersDedupesAndSorts(t *testing.T) {
	rootA, rootB := t.TempDir(), t.TempDir()
	now := time.Now()
	writeFileAt(t, filepath.Join(rootA, "sub", "old.jsonl"), "{}", now.Add(-48*time.Hour))
	writeFileAt(t, filepath.Join(rootA, "new.jsonl"), "{}", now)
	writeFileAt(t, filepath.Join(rootA, "skip.txt"), "x", now)
	writeFileAt(t, filepath.Join(rootB, "mid.jsonl"), "{}", now.Add(-time.Hour))

	roots := []string{rootA, rootB, rootA, filepath.Join(rootB, "missing"), " "}
	files, err := ListSessionFiles(roots, ListOptions{Suffix: ".jsonl"})
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 3 {
		t.Fatalf("got %d files, want 3: %v", len(files), files)
	}
	SortByModTime(files, true)
	want := []string{
		filepath.Join(rootA, "new.jsonl"),
		filepath.Join(rootB, "mid.jsonl"),
		filepath.Join(rootA, "sub", "old.jsonl"),
	}
	if got := FilePaths(files); !reflect.DeepEqual(got, want) {
		t.Fatalf("newest-first = %v, want %v", got, want)
	}

	recent, err := ListSessionFiles(roots, ListOptions{Suffix: ".jsonl", ModifiedSince: now.Add(-2 * time.Hour)})
	if err != nil || len(recent) != 2 {
		t.Fatalf("recent = %v, err %v; want 2 files", recent, err)
	}
	SortByPath(recent)
	if recent[0].Path > recent[1].Path {
		t.Fatalf("not sorted by path: %v", recent)
	}
}

func TestOpenCodeDatabasesFiltersByName(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	writeFileAt(t, filepath.Join(dir, "opencode.db"), "", now)
	writeFileAt(t, filepath.Join(dir, "opencode-dev.db"), "", now)
	writeFileAt(t, filepath.Join(dir, "other.db"), "", now)
	writeFileAt(t, filepath.Join(dir, "opencode.db-wal"), "", now)

	files, err := OpenCodeDatabases(dir)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{filepath.Join(dir, "opencode-dev.db"), filepath.Join(dir, "opencode.db")}
	if got := FilePaths(files); !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	missing, err := OpenCodeDatabases(filepath.Join(dir, "nope"))
	if err != nil || len(missing) != 0 {
		t.Fatalf("missing dir = %v, %v; want empty", missing, err)
	}
}

func TestForEachLine(t *testing.T) {
	path := filepath.Join(t.TempDir(), "a.jsonl")
	writeFileAt(t, path, "one\ntwo\n\nthree", time.Now())

	var got []string
	err := ForEachLine(path, 1024, func(line []byte) error {
		got = append(got, string(line))
		return nil
	})
	if err != nil || !reflect.DeepEqual(got, []string{"one", "two", "", "three"}) {
		t.Fatalf("got %q, err %v", got, err)
	}

	stop := errors.New("stop")
	if err := ForEachLine(path, 1024, func([]byte) error { return stop }); !errors.Is(err, stop) {
		t.Fatalf("callback error not returned: %v", err)
	}
	long := filepath.Join(t.TempDir(), "long.jsonl")
	writeFileAt(t, long, strings.Repeat("x", 200*1024), time.Now())
	if err := ForEachLine(long, 128*1024, func([]byte) error { return nil }); err == nil {
		t.Fatal("expected too-long-line error")
	}
	if err := ForEachLine(path+".missing", 1024, func([]byte) error { return nil }); err == nil {
		t.Fatal("expected open error")
	}
}
