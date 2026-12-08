// Package layouts holds what the layout steps of the home upgrade share: the
// contract the upgrade framework (package upgrade) runs a step through, and
// helpers that read a home of an older layout. Each step lives in its own
// package, layoutN, which turns layout N-1 into N.
//
// A step describes what layout N-1 looks like and how it becomes N. It must
// not lean on business code that keeps changing, such as the memory
// service, or a later change would silently change an old step. depguard
// keeps every step off the business packages: a step may read and write
// files, and the database with sqlite.
package layouts

import (
	"context"
	"os"
	"path/filepath"
	"strings"
)

// Backup is the backup of one upgrade. A step saves what it changes or
// removes, and records what it creates, before it changes anything.
type Backup interface {
	// Save copies paths, files or whole directories, into the backup.
	// Missing paths are skipped.
	Save(paths ...string) error
	// Created records paths the step creates: a restore sets them aside.
	Created(paths ...string) error
}

// Report collects what a step did, for the report of the upgrade.
type Report interface {
	Done(format string, args ...any)
	Warn(format string, args ...any)
	// Fail records something the step could not do that does not stop the
	// upgrade; the marker lists it for yishan upgrade --retry.
	Fail(format string, args ...any)
}

// StepPlan is what one step would do to a home. Planning only reads.
type StepPlan interface {
	// Empty reports whether the home holds nothing the step changes: the
	// upgrade only raises the layout in the marker.
	Empty() bool
	// Describe lists what the step does, one line each, for a dry run.
	Describe() []string
	// Apply runs the step. It backs up what it changes first. An error stops
	// the upgrade before the marker reaches the step's layout.
	Apply(ctx context.Context, b Backup, report Report) error
}

// Step turns a home of layout To-1 into layout To.
type Step struct {
	To int
	// Release is the Yishan version that introduced layout To.
	Release string
	// FromRelease is the Yishan version that wrote layout To-1, for the name
	// of the backup and the marker's upgraded_from.
	FromRelease string
	Plan        func(home string) (StepPlan, error)
	// Retry does again what an earlier run left as problems; nil when the
	// step leaves none.
	Retry func(ctx context.Context, home string, b Backup, report Report)
	// RunDirs are the directories where a daemon of layout To-1 keeps its
	// run state, besides run/; the upgrade stops those daemons. Nil when
	// layout To-1 has none of its own.
	RunDirs func(home string) []string
}

// SaveAndMark backs up paths and records them as created, so a restore sets
// aside what the step wrote there and puts back what was there before.
func SaveAndMark(b Backup, paths ...string) error {
	if err := b.Save(paths...); err != nil {
		return err
	}
	return b.Created(paths...)
}

// Exists reports whether path exists; a broken symlink exists.
func Exists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

// RelInside returns path relative to dir when path is inside dir or is dir.
func RelInside(dir, path string) (string, bool) {
	rel, err := filepath.Rel(dir, path)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", false
	}
	return rel, true
}

// InsideAny reports whether path is inside one of dirs.
func InsideAny(path string, dirs []string) bool {
	for _, dir := range dirs {
		if _, ok := RelInside(dir, path); ok {
			return true
		}
	}
	return false
}
