package shellenv

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFindExecutableSkipsExcludedDirs(t *testing.T) {
	excluded, open := t.TempDir(), t.TempDir()
	for _, dir := range []string{excluded, open} {
		if err := os.WriteFile(filepath.Join(dir, "tool"), []byte("#!/bin/sh\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	pathValue := excluded + string(os.PathListSeparator) + open

	got, ok := findExecutable("tool", pathValue, "", false, []string{excluded})
	if !ok || got != filepath.Join(open, "tool") {
		t.Fatalf("got %q, %v; want tool in %s", got, ok, open)
	}
	if _, ok := findExecutable("tool", excluded, "", false, []string{excluded}); ok {
		t.Fatalf("expected excluded directory to be skipped")
	}
}

func TestFindExecutableWindowsExtensions(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "tool.cmd"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, ok := findExecutable("tool", dir, ".EXE; .CMD ;.exe", true, nil)
	if !ok || got != filepath.Join(dir, "tool.cmd") {
		t.Fatalf("got %q, %v", got, ok)
	}
	if exts := executableExtensions("tool.exe", ".CMD", true); len(exts) != 1 || exts[0] != "" {
		t.Fatalf("explicit extension should skip PATHEXT, got %v", exts)
	}
	if exts := executableExtensions("tool", "", true); len(exts) != 4 {
		t.Fatalf("expected default PATHEXT list, got %v", exts)
	}
}
