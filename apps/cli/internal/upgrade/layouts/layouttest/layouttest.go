// Package layouttest holds what the tests of the home upgrade share: sample
// homes of each layout, file helpers, and a Backup and Report that record
// what a step does. Only tests import it.
//
// The sample homes are frozen like the steps: they write the files an older
// release left, as literal text, not through the code that writes them today.
// layoutN.go holds the home of layout N; it goes once no step starts from it.
//
// It must not import package upgrade: the tests of a step import it, and
// upgrade imports the steps. A sample home therefore has no marker.
package layouttest

import (
	"context"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/upgrade/layouts"
)

// Time dates the upgrades of the tests.
var Time = time.Date(2026, 12, 5, 15, 30, 0, 0, time.UTC)

// WriteFile writes content to path, creating its directories.
func WriteFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

// ReadFile returns the content of path.
func ReadFile(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// Symlink makes link point at target, creating the link's directory.
func Symlink(t *testing.T, target, link string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(link), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
}

// AssertMissing fails when path exists.
func AssertMissing(t *testing.T, path string) {
	t.Helper()
	if _, err := os.Lstat(path); !os.IsNotExist(err) {
		t.Fatalf("%s exists (err %v), want it gone", path, err)
	}
}

// UserHome makes a user home for the test, so ~/.yishan is the default
// Yishan home, and returns it with symlinks resolved.
func UserHome(t *testing.T) string {
	t.Helper()
	userHome, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", userHome)
	t.Setenv("USERPROFILE", userHome)
	return userHome
}

// Snapshot reads every file under root outside the backups/ directories.
func Snapshot(t *testing.T, root string) map[string]string {
	t.Helper()
	files := map[string]string{}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		if entry.IsDir() && entry.Name() == "backups" {
			return filepath.SkipDir
		}
		switch {
		case entry.Type()&fs.ModeSymlink != 0:
			target, _ := os.Readlink(path)
			files[rel] = "link: " + target
		case !entry.IsDir():
			files[rel] = ReadFile(t, path)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
}

// Report records what a step reports.
type Report struct {
	DoneLines []string
	WarnLines []string
	FailLines []string
}

func (r *Report) Done(format string, args ...any) {
	r.DoneLines = append(r.DoneLines, fmt.Sprintf(format, args...))
}

func (r *Report) Warn(format string, args ...any) {
	r.WarnLines = append(r.WarnLines, fmt.Sprintf(format, args...))
}

func (r *Report) Fail(format string, args ...any) {
	r.FailLines = append(r.FailLines, fmt.Sprintf(format, args...))
}

// Backup records what a step backs up, without copying anything.
type Backup struct {
	Saved  []string
	Marked []string
}

func (b *Backup) Save(paths ...string) error {
	b.Saved = append(b.Saved, paths...)
	return nil
}

func (b *Backup) Created(paths ...string) error {
	b.Marked = append(b.Marked, paths...)
	return nil
}

// Apply plans step on home and applies it, and returns what it reported.
func Apply(t *testing.T, step layouts.Step, home string) *Report {
	t.Helper()
	plan, err := step.Plan(home)
	if err != nil {
		t.Fatal(err)
	}
	report := &Report{}
	if err := plan.Apply(context.Background(), &Backup{}, report); err != nil {
		t.Fatal(err)
	}
	return report
}
