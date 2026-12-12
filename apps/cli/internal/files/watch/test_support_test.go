package watch

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
	"yishan/apps/cli/internal/git"
	gitexec "yishan/apps/cli/internal/git/exec"
)

// testLinkName is the followed link name the workspace uses in production.
const testLinkName = ".my-context"

// testConfig is the production Config shape for tests.
func testConfig() Config {
	return Config{Git: git.NewClient(), LinkName: testLinkName}
}

func newEventBus() *eventBus {
	return &eventBus{events: make(chan frontendEvent, 128)}
}

func (h *eventBus) Publish(event frontendEvent) {
	h.events <- event
}

func (h *eventBus) Subscribe() (uint64, <-chan frontendEvent) {
	return 1, h.events
}

func (h *eventBus) Unsubscribe(_ uint64) {}

type eventBusWatcherSink struct {
	events *eventBus
}

func (s eventBusWatcherSink) FilesChanged(event FilesChanged) {
	if s.events == nil {
		return
	}
	s.events.Publish(frontendEvent{
		Topic: "workspace.files.changed",
		Payload: map[string]any{
			"workspaceId":           event.ID,
			"workspaceWorktreePath": event.Root,
			"changedRelativePaths":  event.Paths,
		},
	})
}

func (s eventBusWatcherSink) GitChanged(event GitChanged) {
	if s.events == nil {
		return
	}
	payload := map[string]any{
		"workspaceId":           event.ID,
		"workspaceWorktreePath": event.Root,
		"affectsBranch":         event.AffectsBranch,
	}
	if event.Branch != "" {
		payload["currentBranch"] = event.Branch
	}
	s.events.Publish(frontendEvent{Topic: "git.changed", Payload: payload})
}

func newManagerForEventBus(events *eventBus, onGitChanged func(worktreePath string)) *Manager {
	manager := New(testConfig())
	// No startup lag: tests write right after Watch without guessing sleeps.
	manager.startupLag = 0
	sink := eventBusWatcherSink{events: events}
	manager.OnFilesChanged(sink.FilesChanged)
	manager.OnGitChanged(sink.GitChanged)
	if onGitChanged != nil {
		manager.OnGitChanged(func(event GitChanged) { onGitChanged(event.Root) })
	}
	return manager
}

func initGitRepo(t *testing.T, root string) {
	t.Helper()
	cmd := exec.Command("git", "init", root)
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git init failed: %v (%s)", err, string(output))
	}
}

func expectEventTopic(t *testing.T, events <-chan frontendEvent, wantTopic string) frontendEvent {
	t.Helper()
	deadline := time.After(3 * time.Second)

	for {
		select {
		case event := <-events:
			if event.Topic == wantTopic {
				return event
			}
		case <-deadline:
			t.Fatalf("timed out waiting for %s event", wantTopic)
		}
	}
}

func expectNoEvent(t *testing.T, events <-chan frontendEvent, wait time.Duration) {
	t.Helper()

	select {
	case event := <-events:
		t.Fatalf("expected no event, got topic %q", event.Topic)
	case <-time.After(wait):
	}
}

func drainEvents(events <-chan frontendEvent, wait time.Duration) {
	timer := time.NewTimer(wait)
	defer timer.Stop()

	for {
		select {
		case <-events:
		case <-timer.C:
			return
		}
	}
}

func expectChangedPath(t *testing.T, event frontendEvent, wantPath string) {
	t.Helper()
	expectChangedPathInSet(t, event, []string{wantPath})
}

func expectChangedPathInSet(t *testing.T, event frontendEvent, wantPaths []string) {
	t.Helper()

	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatal("expected map payload")
	}
	paths, ok := payload["changedRelativePaths"].([]string)
	if !ok {
		t.Fatal("expected []string changedRelativePaths")
	}
	for _, wantPath := range wantPaths {
		if containsPath(paths, wantPath) {
			return
		}
	}
	t.Fatalf("expected one of changed paths %v, got %v", wantPaths, paths)
}

func containsPath(paths []string, want string) bool {
	for _, path := range paths {
		if path == want {
			return true
		}
	}
	return false
}

func containsPathWithSuffix(paths []string, suffix string) bool {
	for _, path := range paths {
		if strings.HasSuffix(path, suffix) {
			return true
		}
	}
	return false
}

func evalSymlinks(t *testing.T, path string) string {
	t.Helper()
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		t.Fatal(err)
	}
	return resolved
}

func skipDarwinWatcherIntegrationTest(t *testing.T) {
	t.Helper()
	if runtime.GOOS == "darwin" {
		t.Skip(
			"darwin fsevents integration is covered by internal/fswatch unit tests; daemon-level watcher integration " +
				"tests are flaky on macOS",
		)
	}
}

func writeUntilEvent(filePath string, content string, interval time.Duration, stop <-chan struct{}) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		_ = os.WriteFile(filePath, []byte(content), 0o644)
		select {
		case <-stop:
			return
		case <-ticker.C:
		}
	}
}

type eventBus struct {
	events chan frontendEvent
}

type frontendEvent struct {
	Topic   string
	Payload any
}

func removeWorktree(t *testing.T, worktreePath string) {
	t.Helper()
	if err := os.RemoveAll(worktreePath); err != nil {
		t.Fatal(err)
	}
}

func replaceWorktreeWithFile(t *testing.T, worktreePath string) {
	t.Helper()
	removeWorktree(t, worktreePath)
	if err := os.WriteFile(worktreePath, nil, 0o644); err != nil {
		t.Fatal(err)
	}
}

// newClassifyEntry builds a ready rootWatcher for root whose events go to bus.
func newClassifyEntry(t *testing.T, root string, bus *eventBus) *rootWatcher {
	t.Helper()
	w := New(testConfig()).buildRootWatcher("workspace-1", root)
	w.sink = eventBusWatcherSink{events: bus}
	w.readyAt = time.Now().Add(-time.Minute)
	t.Cleanup(w.close)
	return w
}

// newLinkedWorktree creates a main repository with one commit and a linked
// worktree on branch feature. It returns the worktree root and the common dir.
func newLinkedWorktree(t *testing.T) (string, string) {
	t.Helper()
	base := evalSymlinks(t, t.TempDir())
	main := filepath.Join(base, "main")
	runGitCommand(t, base, "init", main)
	runGitCommand(t, main, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-m", "init")
	worktree := filepath.Join(base, "feature")
	runGitCommand(t, main, "worktree", "add", "-b", "feature", worktree)
	return worktree, filepath.Join(main, ".git")
}

func runGitCommand(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v (%s)", args, err, output)
	}
}

func expectGitChanged(t *testing.T, events <-chan frontendEvent, wantAffectsBranch bool) {
	t.Helper()
	event := expectEventTopic(t, events, "git.changed")
	payload, _ := event.Payload.(map[string]any)
	if payload["affectsBranch"] != wantAffectsBranch {
		t.Fatalf("git.changed payload = %#v, want affectsBranch %v", payload, wantAffectsBranch)
	}
}

type watcherCommandFunc func(context.Context, ...string) (*exec.Cmd, bool)

func (command watcherCommandFunc) CommandContext(ctx context.Context, args ...string) (*exec.Cmd, bool) {
	return command(ctx, args...)
}

type watcherTestGit struct {
	*git.Client
	command watcherCommandFunc
}

func installGitCommand(w *rootWatcher, command watcherCommandFunc) {
	w.gitClient = &watcherTestGit{Client: git.NewClientWithRunner(command), command: command}
}

func defaultGitCommand(ctx context.Context, args ...string) (*exec.Cmd, bool) {
	return gitexec.DefaultRunner().CommandContext(ctx, args...)
}
