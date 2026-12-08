package memory

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/platform/config"
)

// fakeProjects knows a fixed set of projects.
type fakeProjects map[string]bool

func (f fakeProjects) HasProject(_ context.Context, projectID string) (bool, error) {
	return f[projectID], nil
}

type serviceFixture struct {
	svc         *Service
	home        string
	contextRoot string
	worktree    string
	// projectDir is the entry directory of p1.
	projectDir string
	today      time.Time
}

// newServiceFixture builds a service with a Yishan home, a project p1 whose
// worktree links its context root, a project bare with no checkout or
// context root, and a settable clock.
func newServiceFixture(t *testing.T) *serviceFixture {
	t.Helper()
	f := &serviceFixture{home: t.TempDir(), today: time.Date(2026, 12, 4, 10, 0, 0, 0, time.Local)}
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	f.contextRoot, f.worktree = root, t.TempDir()
	if err := os.Symlink(root, filepath.Join(f.worktree, config.ContextDirName())); err != nil {
		t.Fatal(err)
	}
	projectsDir := filepath.Join(f.home, "projects")
	f.projectDir = filepath.Join(projectsDir, "p1")
	svc, err := NewService(Deps{
		DBPath: filepath.Join(t.TempDir(), "memory.db"), UserDir: filepath.Join(f.home, "user"),
		ProjectsDir: projectsDir, Projects: fakeProjects{"p1": true, "bare": true},
		Now: func() time.Time { return f.today },
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	f.svc = svc
	return f
}
