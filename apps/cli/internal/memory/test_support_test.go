package memory

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/platform/config"
)

// fakeProjects resolves projects from a fixed table.
type fakeProjects map[string]ProjectInfo

func (f fakeProjects) ResolveProject(_ context.Context, projectID string) (ProjectInfo, error) {
	info, ok := f[projectID]
	if !ok {
		return ProjectInfo{}, ErrInvalidTarget
	}
	return info, nil
}

type serviceFixture struct {
	svc         *Service
	home        string
	contextRoot string
	worktree    string
	today       time.Time
}

// newServiceFixture builds a service with a Yishan home, one project p1 in
// org o1 whose worktree links its context root, and a settable clock.
func newServiceFixture(t *testing.T) *serviceFixture {
	t.Helper()
	f := &serviceFixture{home: t.TempDir(), today: time.Date(2026, 12, 4, 10, 0, 0, 0, time.Local)}
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	f.contextRoot, f.worktree = root, t.TempDir()
	if err := os.Symlink(root, filepath.Join(f.worktree, config.ContextDirName)); err != nil {
		t.Fatal(err)
	}
	svc, err := NewService(Deps{
		DBPath: filepath.Join(t.TempDir(), "memory.db"), UserDir: filepath.Join(f.home, "user"),
		LegacyDir: filepath.Join(f.home, "memory"),
		OrgsDir:   filepath.Join(f.home, "orgs"),
		Projects:  fakeProjects{"p1": {OrgID: "o1", ContextRoot: root}, "bare": {OrgID: "o1"}},
		Now:       func() time.Time { return f.today },
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	f.svc = svc
	return f
}
