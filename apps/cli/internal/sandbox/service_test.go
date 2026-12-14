package sandbox

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"yishan/apps/cli/internal/git"
)

// checkout is a main checkout with a linked worktree beside it.
type checkout struct{ root, main, worktree string }

func newCheckout(t *testing.T) checkout {
	t.Helper()
	root := t.TempDir()
	c := checkout{root: root, main: filepath.Join(root, "main"), worktree: filepath.Join(root, "worktree")}
	runGit(t, root, "init", "-q", "-b", "main", c.main)
	runGit(t, c.main, "commit", "-q", "--allow-empty", "-m", "first")
	runGit(t, c.main, "worktree", "add", "-q", c.worktree, "-b", "work")
	return c
}

func runGit(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir, cmd.Env = dir, gitEnv()
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v: %s", args, err, out)
	}
}

func gitEnv() []string {
	return append(os.Environ(), "GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@example.com",
		"GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@example.com", "GIT_CONFIG_GLOBAL=/dev/null")
}

// newTestService allows no shared folders, since test folders are in the
// temporary folder, and records nothing.
func newTestService(stored string) *Service {
	return NewService(Deps{
		Preferences: preferenceStub{value: stored}, HooksDir: git.NewClient().HooksDir,
		ContextLinkName: ".my-context", Folders: []string{},
	})
}

func needsSandbox(t *testing.T) {
	t.Helper()
	if !supported() {
		t.Skip("needs macOS")
	}
	if err := probe(t.Context(), profile{mode: ModeRecord, tag: "test"}.args()); err != nil {
		t.Skipf("the tests run in a sandbox themselves: %v", err)
	}
}

// shell runs script as a launch in the worktree.
func shell(t *testing.T, service *Service, dir, script string) (string, error) {
	t.Helper()
	command, err := service.Prepare(t.Context(), Launch{
		Owner: Owner{Kind: OwnerChat, SessionID: "s", ProjectID: "p"}, WorkspacePath: dir,
		Binary: "/bin/sh", Args: []string{"-c", script}, Domains: []string{"own.test"},
	})
	if err != nil {
		t.Fatalf("prepare: %v", err)
	}
	defer command.Release()
	cmd := exec.Command(command.Binary, command.Args...)
	cmd.Dir, cmd.Env = dir, append(gitEnv(), command.Env...)
	out, err := cmd.CombinedOutput()
	return string(out), err
}

func TestPrepare_EnforceBlocksWritesOutside(t *testing.T) {
	needsSandbox(t)
	c := newCheckout(t)
	contextDir, extra := filepath.Join(c.root, "context"), filepath.Join(c.root, "it's (\"extra\")")
	for _, dir := range []string{contextDir, extra} {
		if err := os.Mkdir(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(contextDir, filepath.Join(c.worktree, ".my-context")); err != nil {
		t.Fatal(err)
	}
	extraLink := filepath.Join(c.root, "extra-link")
	if err := os.Symlink(extra, extraLink); err != nil {
		t.Fatal(err)
	}
	service := newTestService(`{"write":{"mode":"enforce","folders":["` + extraLink + `"]}}`)
	cases := []struct {
		name, script string
		blocked      bool
	}{
		{name: "own workspace", script: "echo a > a"},
		{name: "context link", script: "echo a > .my-context/note"},
		{name: "allowed folder behind a symlink", script: "echo a > ../extra-link/a"},
		{name: "commit", script: "echo b > b && git add b && git commit -qm b"},
		{name: "main checkout", script: "echo a > ../main/a", blocked: true},
		{name: "rename out", script: "echo a > out && mv out ../out", blocked: true},
		{name: "child process", script: "/bin/sh -c '/usr/bin/touch ../main/child'", blocked: true},
		{name: "git hook", script: "echo a > ../main/.git/hooks/pre-commit", blocked: true},
		{name: "move the hooks folder", script: "mv ../main/.git/hooks ../main/.git/other", blocked: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			out, err := shell(t, service, c.worktree, tc.script)
			if tc.blocked && (err == nil || !strings.Contains(out, "Operation not permitted")) {
				t.Fatalf("err = %v, output %q, want the write blocked", err, out)
			}
			if !tc.blocked && err != nil {
				t.Fatalf("%v: %s", err, out)
			}
		})
	}
}

func TestPrepare_EnforceBlocksAConfiguredHooksFolder(t *testing.T) {
	needsSandbox(t)
	c := newCheckout(t)
	service := newTestService(`{"write":{"mode":"enforce"}}`)
	runGit(t, c.main, "config", "core.hooksPath", filepath.Join(c.main, ".git", "team-hooks"))
	if out, err := shell(t, service, c.worktree, "mkdir ../main/.git/team-hooks"); err == nil {
		t.Fatalf("a hooks folder in the Git directory was written: %s", out)
	}
	// Installing husky writes hooks among the workspace's own files.
	runGit(t, c.main, "config", "core.hooksPath", ".husky/_")
	if out, err := shell(t, service, c.worktree, "mkdir -p .husky/_ && echo a > .husky/_/pre-commit"); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}

func TestPrepare_RecordLetsWritesThrough(t *testing.T) {
	needsSandbox(t)
	c := newCheckout(t)
	service := newTestService(`{"write":{"mode":"record"}}`)
	if out, err := shell(t, service, c.worktree, "echo a > ../main/a"); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}

func TestPrepare_PassesExitCodeAndProcess(t *testing.T) {
	needsSandbox(t)
	_, err := shell(t, newTestService(`{"write":{"mode":"enforce"}}`), t.TempDir(), "exit 7")
	var exit *exec.ExitError
	if !errors.As(err, &exit) || exit.ExitCode() != 7 {
		t.Fatalf("err = %v, want exit code 7", err)
	}
}

func testLaunch(ownSandbox bool) Launch {
	return Launch{
		WorkspacePath: "/nowhere", Binary: "/bin/agent", Args: []string{"-p", "x"}, OwnSandbox: ownSandbox,
		LimitArgs: func(limits Limits) ([]string, error) {
			return []string{fmt.Sprintf("--blocks=%v", limits)}, nil
		},
	}
}

func TestPrepare_OffStartsThePlainCommand(t *testing.T) {
	for name, service := range map[string]*Service{
		"off": newTestService(`{"write":{"mode":"off"}}`), "unset": newTestService(""), "no service": nil,
	} {
		command, err := service.Prepare(t.Context(), testLaunch(true))
		if err != nil || command.Binary != "/bin/agent" || !slices.Equal(command.Args, []string{"-p", "x"}) ||
			command.Notice != "" {
			t.Errorf("%s: got %+v, %v, want the command as it is", name, command, err)
		}
	}
}

func TestPrepare_OwnSandbox(t *testing.T) {
	command, err := newTestService(`{"write":{"mode":"record"}}`).Prepare(t.Context(), testLaunch(true))
	if err != nil || command.Binary != "/bin/agent" || command.Notice == "" {
		t.Fatalf("record: got %+v, %v, want the plain command and a notice", command, err)
	}
	needsSandbox(t)
	launch := testLaunch(true)
	launch.WorkspacePath = t.TempDir()
	command, err = newTestService(`{"write":{"mode":"enforce"}}`).Prepare(t.Context(), launch)
	if err != nil || command.Binary != sandboxExec ||
		!slices.Equal(command.Args[len(command.Args)-4:], []string{"/bin/agent", "-p", "x", "--blocks={true false}"}) {
		t.Fatalf("enforce: got %+v, %v, want the sandbox and its arguments", command, err)
	}
}

func TestPrepare_WhenTheSandboxCannotStart(t *testing.T) {
	c := newCheckout(t)
	prepare := func(mode string) (Command, error) {
		service := newTestService(`{"write":{"mode":"` + mode + `"}}`)
		service.deps.HooksDir = func(context.Context, string) (string, error) { return "", errors.New("git is broken") }
		launch := testLaunch(false)
		launch.WorkspacePath = c.worktree
		return service.Prepare(t.Context(), launch)
	}
	if command, err := prepare("enforce"); err == nil || command.Binary != "" {
		t.Fatalf("enforce: got %+v, %v, want an error and nothing to start", command, err)
	}
	command, err := prepare("record")
	if err != nil || command.Binary != "/bin/agent" || command.Notice == "" {
		t.Fatalf("record: got %+v, %v, want the plain command and a notice", command, err)
	}
}

func TestCanAllow(t *testing.T) {
	home := homeFolder()
	cases := map[string]bool{
		"/": false, home: false, filepath.Dir(home): false, "/Library": false,
		filepath.Join(home, "code"): true, "/opt/cache": true, "/repo/.git/hooks": false, "/repo/.git/hooks/x": false,
	}
	for folder, want := range cases {
		if got := canAllow(folder); got != want {
			t.Errorf("canAllow(%q) = %v, want %v", folder, got, want)
		}
	}
}

func TestRealPath(t *testing.T) {
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(root, "real"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(root, "real"), filepath.Join(root, "link")); err != nil {
		t.Fatal(err)
	}
	got, err := realPath(filepath.Join(root, "link", "not", "there"))
	if want := filepath.Join(root, "real", "not", "there"); err != nil || got != want {
		t.Fatalf("realPath = %q, %v, want %q", got, err, want)
	}
	prefixes, err := realPrefixes([]string{filepath.Join(root, "link")})
	if want := []string{filepath.Join(root, "link"), filepath.Join(root, "real")}; err != nil ||
		!slices.Equal(prefixes, want) {
		t.Fatalf("realPrefixes = %v, %v, want %v", prefixes, err, want)
	}
}
