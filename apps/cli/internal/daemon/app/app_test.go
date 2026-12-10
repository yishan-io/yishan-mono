package app

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"testing"
	"time"

	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestBootstrap_PropagatesWSEndpoint(t *testing.T) {
	database := openTestDB(t)
	endpoint := "ws://127.0.0.1:4312/ws"
	application, err := Bootstrap(Config{
		NodeID: "node-1", Database: database, CacheDir: t.TempDir(), DataDir: t.TempDir(), WSEndpoint: endpoint,
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	defer application.Close()

	assertTerminalChildEndpoint(t, application.infra.Terminals, endpoint)
}

func assertTerminalChildEndpoint(t *testing.T, manager *terminal.Manager, endpoint string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	dir := t.TempDir()
	marker := filepath.Join(dir, "endpoint")
	cmd := fmt.Sprintf("printf '%%s' \"$YISHAN_DAEMON_WS_URL\" > %q && mv %q %q", marker+".tmp", marker+".tmp", marker)
	start, err := manager.Start(context.Background(), dir, terminal.StartRequest{
		Command: "sh", Args: []string{"-c", cmd}, Env: []string{"YISHAN_DAEMON_WS_URL=request"},
	})
	if err != nil {
		t.Fatalf("Start: %v", err)
	}
	t.Cleanup(func() { _, _ = manager.Stop(context.Background(), terminal.StopRequest{SessionID: start.SessionID}) })
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if content, err := os.ReadFile(marker); err == nil {
			if string(content) != endpoint {
				t.Fatalf("terminal endpoint = %q, want %q", content, endpoint)
			}
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("timed out waiting for terminal endpoint")
}

// recordingTokenUsage is a tokenusage.Collector fake that counts closes.
type recordingTokenUsage struct {
	closeCalls int
}

func (r *recordingTokenUsage) StartStartupScan() {}

func (r *recordingTokenUsage) Close() { r.closeCalls++ }

func (r *recordingTokenUsage) ScanNow(string) {}

func (r *recordingTokenUsage) Trigger(string, string) {}

func (r *recordingTokenUsage) RequestRecentRecoveryScan(string) {}

// TestBootstrap_HydratesAndWatchesPersistedWorkspaces checks that Bootstrap
// restores a persisted active workspace and attaches a watcher to it.
func TestBootstrap_HydratesAndWatchesPersistedWorkspaces(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	// A persisted active workspace row: hydration must restore it as an open
	// instance and watch registration must attach a filesystem watcher to it.
	database := openTestDB(t)
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "ws-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: root, State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	app, err := Bootstrap(Config{
		NodeID:     "node-1",
		Database:   database,
		CacheDir:   t.TempDir(),
		DataDir:    t.TempDir(),
		TokenUsage: &recordingTokenUsage{},
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	defer app.Close()

	if !reflect.DeepEqual(app.transport.Router.Methods(), MethodTable()) {
		t.Fatal("daemon router methods differ from the generated contract method table")
	}

	// Hydration restored the persisted workspace as an open instance.
	if _, ok := app.state.Registry.Get("ws-1"); !ok {
		t.Fatal("expected hydrated workspace instance after Bootstrap")
	}
	// Watch registration followed hydration (no watcher exists before the
	// explicit watch step — the regression this guards).
	if !app.infra.Watcher.IsWatching(root) {
		t.Fatal("expected filesystem watcher registered for hydrated active workspace")
	}
}

// TestAppClose_ClosesOnceAndIsIdempotent checks that Close stops token usage,
// closes the database and is safe to call twice.
func TestAppClose_ClosesOnceAndIsIdempotent(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	database := openTestDB(t)
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "ws-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: root, State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	fake := &recordingTokenUsage{}
	app, err := Bootstrap(Config{
		NodeID:     "node-1",
		Database:   database,
		CacheDir:   t.TempDir(),
		DataDir:    t.TempDir(),
		TokenUsage: fake,
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}

	if err := app.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	if fake.closeCalls != 1 {
		t.Fatalf("expected token usage closed once, got %d", fake.closeCalls)
	}
	if err := database.Ping(); err == nil {
		t.Fatal("expected local database closed after app.Close")
	}
	// Second close must be a no-op (daemon shutdown paths may race).
	if err := app.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
}

// TestBootstrap_WiresCreateFollowUpToTheYishanAgent checks that task runs go
// to the Yishan agent service, and that with the agent off (a nil service) a
// task run fails instead of panicking.
func TestBootstrap_WiresCreateFollowUpToTheYishanAgent(t *testing.T) {
	database := openTestDB(t)
	app, err := Bootstrap(Config{
		NodeID: "node-1", Database: database, CacheDir: t.TempDir(), DataDir: t.TempDir(),
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	defer app.Close()

	followUp := reflect.ValueOf(app.svc.Workspaces).Elem().FieldByName("deps").FieldByName("CreateFollowUp")
	if followUp.IsNil() || followUp.Elem().Pointer() != reflect.ValueOf(app.svc.NativeAgent).Pointer() {
		t.Fatal("workspace create follow-up is not the Yishan agent service")
	}
	plan := workspace.CreatePlan{LocalCreate: &workspace.CreateRequest{TaskRun: &workspace.TaskRunConfig{Prompt: "go"}}}
	if result := app.svc.NativeAgent.AfterCreate(plan, workspace.Workspace{ID: "w1"}); result.Status != "failed" {
		t.Fatalf("task run with the agent off = %+v, want failed", result)
	}
}
