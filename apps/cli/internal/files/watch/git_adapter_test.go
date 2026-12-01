package watch

import (
	"context"
	"os/exec"
	"testing"

	"yishan/apps/cli/internal/git"
	gitexec "yishan/apps/cli/internal/git/exec"
)

type watcherCommandFunc func(context.Context, ...string) (*exec.Cmd, bool)

func (command watcherCommandFunc) CommandContext(ctx context.Context, args ...string) (*exec.Cmd, bool) {
	return command(ctx, args...)
}

type watcherTestGit struct {
	*git.Client
	command watcherCommandFunc
}

func installGitCommand(w *rootWatcher, command watcherCommandFunc) {
	w.gitService = &watcherTestGit{Client: git.NewClientWithRunner(command), command: command}
}

func defaultGitCommand(ctx context.Context, args ...string) (*exec.Cmd, bool) {
	return gitexec.DefaultRunner().CommandContext(ctx, args...)
}

func TestGitCommandAdapter_PreservesOriginalContext(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	w := newIgnoreTestWatcher(t)
	installGitCommand(w, func(commandCtx context.Context, args ...string) (*exec.Cmd, bool) {
		if commandCtx != ctx {
			t.Error("adapter replaced original context")
		}
		return defaultGitCommand(commandCtx, args...)
	})
	if err := w.gitService.WorktreeReady(ctx, w.path); err != nil {
		t.Fatal(err)
	}
	if _, err := w.gitService.CheckIgnoredPaths(ctx, w.path, []string{"visible"}); err != nil {
		t.Fatal(err)
	}
	if _, err := w.gitService.HeadName(ctx, w.path); err == nil {
		t.Fatal("unborn branch should fail")
	}
}
