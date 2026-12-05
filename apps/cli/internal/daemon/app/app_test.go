package app

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"testing"
	"time"

	"yishan/apps/cli/internal/rpc"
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

	if application.svc.Agents == nil || application.svc.Agents.DaemonWSEndpoint() != endpoint {
		t.Fatal("expected endpoint propagated to Pi service")
	}
	t.Run("terminal child", func(t *testing.T) {
		assertTerminalChildEndpoint(t, application.infra.Terminals, endpoint)
	})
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
	t.Cleanup(func() { _, _ = manager.Stop(terminal.StopRequest{SessionID: start.SessionID}) })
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

// recordingTokenUsage is a tokenusage.Collector fake that records startup/shutdown
// calls and probes the local database during those calls, so tests can
// characterize the order of Bootstrap and Close relative to hydration and the
// database handle.
type recordingTokenUsage struct {
	db                  *sql.DB
	scanStarted         int
	closeCalls          int
	closedBeforeDBClose bool
}

func newRecordingTokenUsage(db *sql.DB) *recordingTokenUsage {
	return &recordingTokenUsage{db: db}
}

func (r *recordingTokenUsage) StartStartupScan() {
	r.scanStarted++
}

func (r *recordingTokenUsage) Close() {
	r.closeCalls++
	// Characterize shutdown order: token usage must stop while the database is
	// still open; the app closes the database last.
	if err := r.db.Ping(); err != nil {
		r.closedBeforeDBClose = true
	}
}

func (r *recordingTokenUsage) ScanNow(string) {}

func (r *recordingTokenUsage) Trigger(string, string) {}

func (r *recordingTokenUsage) RequestRecentRecoveryScan(string) {}

// TestBootstrap_StartupSequence characterizes the daemon startup order: the
// account-scoped database is migrated by the process layer, Bootstrap composes
// the service graph, hydrates persisted workspaces, registers filesystem
// watchers for every active one, opens the memory service, and starts the
// token-usage startup scan last.
func TestBootstrap_StartupSequence(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	// A persisted active workspace row: hydration must restore it as an open
	// instance and watch registration must attach a filesystem watcher to it.
	database := openTestDB(t)
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "ws-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: root, State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	dataDir := t.TempDir()
	fake := newRecordingTokenUsage(database)
	app, err := Bootstrap(Config{
		NodeID:     "node-1",
		Database:   database,
		CacheDir:   t.TempDir(),
		DataDir:    dataDir,
		TokenUsage: fake,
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
	// Service graph is fully composed.
	if app.svc.Memory == nil {
		t.Fatal("expected memory service after Bootstrap")
	}
	if app.infra.AgentProcs == nil || app.svc.Models == nil || app.infra.Events == nil {
		t.Fatal("expected full service graph after Bootstrap")
	}
	if app.state.PRTracker == nil || app.infra.Watcher == nil {
		t.Fatal("expected full service graph after Bootstrap")
	}
	// The startup scan ran exactly once (background tasks start after hydrate
	// + watch in the startup sequence).
	if fake.scanStarted != 1 {
		t.Fatalf("expected token usage startup scan once, got %d", fake.scanStarted)
	}
	// The memory database lives under the account data dir.
	if _, err := os.Stat(filepath.Join(dataDir, "memory", "memory.db")); err != nil {
		t.Fatalf("expected memory database under account dir: %v", err)
	}
}

// TestAppClose_ShutdownOrder characterizes the daemon shutdown order: the
// event hub subscription, PR tracker, token usage, memory, agent manager, and
// model list stop before the background tasks are canceled, and the local
// database closes last. Close is safe to call twice.
func TestAppClose_ShutdownOrder(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	database := openTestDB(t)
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "ws-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: root, State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	fake := newRecordingTokenUsage(database)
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
	if fake.closedBeforeDBClose {
		t.Fatal("token usage closed after the database was already closed; shutdown order violated")
	}
	// The database handle is closed by Close (it was previously the daemon
	// runtime's final cleanup step).
	if err := database.Ping(); err == nil {
		t.Fatal("expected local database closed after app.Close")
	}
	// Second close must be a no-op (daemon shutdown paths may race).
	if err := app.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
}

func TestBootstrap_WiresWorkspaceAgentCleanupLifecycle(t *testing.T) {
	t.Setenv("HOME", t.TempDir()) // the close scans the agent sessions under HOME
	t.Setenv("YISHAN_HOME", "")
	database := openTestDB(t)
	app, err := Bootstrap(Config{
		NodeID: "node-1", Database: database, CacheDir: t.TempDir(), DataDir: t.TempDir(),
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	defer app.Close()

	if app.svc.Agents == nil || app.svc.Workspaces == nil {
		t.Fatal("Bootstrap did not compose agent and workspace services")
	}
	installBootstrapTestPi(t)
	workspacePath := t.TempDir()
	app.state.Registry.Open(workspace.Workspace{ID: "workspace-1", Path: workspacePath})
	unrelatedPath := t.TempDir()
	app.state.Registry.Open(workspace.Workspace{ID: "workspace-2", Path: unrelatedPath})
	if _, err := app.svc.Agents.Start(context.Background(), &rpc.Connection{}, rpc.PiStartParams{
		SessionID: "agent-1", TabID: "tab-1", WorkspaceID: "workspace-1", CWD: workspacePath,
	}); err != nil {
		t.Fatalf("start matching agent through composed service: %v", err)
	}
	if _, err := app.svc.Agents.Start(context.Background(), &rpc.Connection{}, rpc.PiStartParams{
		SessionID: "agent-2", TabID: "tab-2", WorkspaceID: "workspace-2", CWD: unrelatedPath,
	}); err != nil {
		t.Fatalf("start unrelated agent through composed service: %v", err)
	}
	closeWorkspaceAndWait(t, app, database, "workspace-1")
	if _, exists := app.infra.AgentProcs.Session("agent-1"); exists {
		t.Fatal("workspace close did not stop the matching agent")
	}
	if _, exists := app.infra.AgentProcs.Session("agent-2"); !exists {
		t.Fatal("workspace close stopped the unrelated agent")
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

func installBootstrapTestPi(t *testing.T) {
	t.Helper()
	binDir := t.TempDir()
	piPath := filepath.Join(binDir, "pi")
	if err := os.WriteFile(piPath, []byte("#!/bin/sh\nwhile :; do sleep 1; done\n"), 0o755); err != nil {
		t.Fatalf("write test pi: %v", err)
	}
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
}
