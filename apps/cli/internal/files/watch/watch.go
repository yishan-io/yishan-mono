package watch

import (
	"context"
	"time"
)

const (
	watcherDebounce         = 200 * time.Millisecond
	watcherStartupLag       = 300 * time.Millisecond
	gitInfoExcludeRel       = ".git/info/exclude"
	maxChangedPathsPerEvent = 250
)

// FilesChanged reports changed paths under one watched root. Paths are
// slash-separated and relative to Root; an empty list means "refresh all".
type FilesChanged struct {
	ID    string
	Root  string
	Paths []string
}

// GitChanged reports a change to the Git metadata of one watched root.
type GitChanged struct {
	ID            string
	Root          string
	AffectsBranch bool
	// Branch is the current branch when AffectsBranch is set.
	Branch string
}

// notifier receives the debounced events of one root.
type notifier interface {
	FilesChanged(FilesChanged)
	GitChanged(GitChanged)
}

// listeners fans events out to the functions registered on the Manager.
type listeners struct {
	files []func(FilesChanged)
	git   []func(GitChanged)
}

func (l *listeners) FilesChanged(event FilesChanged) {
	for _, listener := range l.files {
		listener(event)
	}
}

func (l *listeners) GitChanged(event GitChanged) {
	for _, listener := range l.git {
		listener(event)
	}
}

// Config configures a Manager.
type Config struct {
	// Git classifies ignored paths and reads HEAD. Nil uses git.New().
	Git Git
	// LinkName names a symlinked directory inside each root that is followed
	// and always watched, even when Git ignores it. Changes under its target
	// are reported as LinkName/<path>. Empty disables link following.
	LinkName string
}

// Git leaves command protocol to Git and scheduling policy to the watcher.
type Git interface {
	WorktreeReady(context.Context, string) error
	CheckIgnoredPaths(context.Context, string, []string) (map[string]bool, error)
	HeadName(context.Context, string) (string, error)
}
