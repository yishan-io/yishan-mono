package service

// Phase 0 of the CLI/daemon refactor plan (architecture/refactor/cli.md):
// record current workspace lifecycle behavior as tests. These tests are the
// regression baseline for Phases 1-6 — they describe today's create/close
// event order, cloud + local record changes, per-step rollback, startup
// hydration, and health transitions. Zero production code is touched.
//
// Reference event sequence for a LOCAL create (current behavior):
//
//	handleWorkspaceCreate (sync):
//	  1. workspaceSnapshotChanged {change:"created"}
//	  2. workspaceCreateStarted   {workspaceId, nodeId}
//	async executeWorkspaceCreate:
//	  3. workspaceCreateProgress  {stepId:"worktree", running}  → completed
//	  4. workspaceCreateProgress  {stepId:"context",  running}  → skipped (ContextEnabled=false)
//	  5. workspaceCreateProgress  {stepId:"setup",    running}  → skipped (no hook)
//	  6. workspaceSnapshotChanged {change:"updated"}            ← finalize (before "complete")
//	  7. workspaceCreateProgress  {stepId:"complete", completed}
//	  8. workspaceCreateCompleted {workspaceId, worktreePath}
//
// A failed create replaces 6-8 with:
//	  workspaceCreateProgress {stepId:"complete", failed}
//	  workspaceCreateFailed   {workspaceId, message}

import (
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
	"yishan/apps/cli/internal/account"
	agentcatalog "yishan/apps/cli/internal/agent/catalog"
	agentchat "yishan/apps/cli/internal/agent/pi/chat"
	agentprocess "yishan/apps/cli/internal/agent/pi/chat/process"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/tokenusage/collect"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspacepr "yishan/apps/cli/internal/workspace/pr"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func (r *apiCallRecorder) add(method string, path string, body string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.calls = append(r.calls, apiCall{method: method, path: path, body: body})
}

func (r *apiCallRecorder) snapshot() []apiCall {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]apiCall, len(r.calls))
	copy(out, r.calls)
	return out
}

func (r *apiCallRecorder) count(method string, pathSuffix string) int {
	r.mu.Lock()
	defer r.mu.Unlock()
	count := 0
	for _, call := range r.calls {
		if call.method == method && strings.HasSuffix(call.path, pathSuffix) {
			count++
		}
	}
	return count
}

// closeStatuses returns the status values of PATCH .../workspaces/close calls
// in the order they were made ("closing", "closed", ...).
func (r *apiCallRecorder) closeStatuses() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []string
	for _, call := range r.calls {
		if call.method != http.MethodPatch || !strings.HasSuffix(call.path, "/workspaces/close") {
			continue
		}
		var payload struct {
			Status string `json:"status"`
		}
		_ = json.Unmarshal([]byte(call.body), &payload)
		if payload.Status == "" {
			payload.Status = "closed"
		}
		out = append(out, payload.Status)
	}
	return out
}

const apiWorkspaceRecord = `{"workspace":{"id":"ws-record","organizationId":"org-1","projectId":"project-1","userId":"user-1","nodeId":"node-1","kind":"worktree","status":"provisioning","branch":"feature","sourceBranch":"main","localPath":"","createdAt":"2026-06-30T00:00:00.000Z","updatedAt":"2026-06-30T00:00:00.000Z"}}`

// newWorkspaceAPIStub serves the workspace CRUD endpoints for org-1/project-1
// and records every request. Unknown paths 404 (usage-collector scans and
// similar best-effort calls tolerate this).
func newTestService(t *testing.T, runtime *account.Session, nodeID string) *Service {
	return newTestServiceWithInspectResolver(t, runtime, nodeID, nil)
}

func newTestServiceWithAgent(t *testing.T, runtime *account.Session, nodeID string) (*Service, *agentchat.Service) {
	return newTestServiceWithAgentAndInspectResolver(t, runtime, nodeID, nil)
}

func newTestServiceWithInspectResolver(
	t *testing.T,
	runtime *account.Session,
	nodeID string,
	inspectResolver func(context.Context, string) (git.InspectResult, error),
) *Service {
	svc, _ := newTestServiceWithAgentAndInspectResolver(t, runtime, nodeID, inspectResolver)
	return svc
}

func newTestServiceWithAgentAndInspectResolver(
	t *testing.T,
	runtime *account.Session,
	nodeID string,
	inspectResolver func(context.Context, string) (git.InspectResult, error),
) (*Service, *agentchat.Service) {
	t.Helper()
	root := t.TempDir()
	events := eventbus.NewHub()
	fileSystem := files.NewFS(nil)
	registry := instance.NewRegistry()
	gitClient := git.NewClient()
	terminals := terminal.NewManager()
	prTracker := workspacepr.New(workspacepr.TrackerDeps{
		Instances: registry,
		Git:       gitClient,
		OnPullRequestUpdated: func(event workspacepr.UpdatedEvent) {
			workspacepr.PublishUpdated(events, event)
		},
		InspectResolver: inspectResolver,
	})
	watchers := watch.New(watch.Config{Git: git.NewClient(), LinkName: workspace.ContextLinkName})
	sink := NewWatchEventSink(events)
	watchers.OnFilesChanged(sink.FilesChanged)
	watchers.OnGitChanged(sink.GitChanged)
	watchers.OnGitChanged(func(event watch.GitChanged) { prTracker.RefreshByPath(event.Root) })
	registry.SetOnRemoved(func(workspaceID string, path string) {
		watchers.Unwatch(path)
		prTracker.StopTracking(workspaceID)
	})

	var agentSvc *agentchat.Service
	svc := New(Deps{
		Registry:       registry,
		Files:          fileSystem,
		Git:            gitClient,
		Terminals:      terminals,
		Events:         events,
		Watchers:       watchers,
		PRTracker:      prTracker,
		NodeID:         nodeID,
		LogFilePath:    filepath.Join(root, "daemon.log"),
		ServerCtx:      context.Background(),
		CreateFollowUp: agentSvc,
		Usage:          collect.NewUsageTracker(),
	})
	agentSvc = agentchat.NewService(agentchat.Deps{
		Workspace:         svc,
		AgentMgr:          agentprocess.NewManager(),
		ModelList:         agentcatalog.NewService(),
		Events:            events,
		Terminals:         terminals,
		AgentLifecycleCtx: context.Background(),
		ServerCtx:         context.Background(),
	})
	router := rpc.NewRouter()
	svc.Register(router)
	svc.router = router
	return svc, agentSvc
}

// newTestHandler builds a plain workspace service with a wired router.
func newTestHandler(t *testing.T) *Service {
	t.Helper()
	return newTestService(t, nil, "node-1")
}

// testDatabases remembers the raw handle behind a test service's store, for
// tests that seed or inspect tables the store does not expose.
var testDatabases sync.Map

// setTestDatabase attaches the local SQLite handle to the service by building
// its workspace store on it.
func (s *Service) setTestDatabase(database *sql.DB) {
	s.deps.WorkspaceStore = workspacestore.NewWorkspaces(database)
	s.deps.CleanupStore = workspacestore.NewCleanups(database)
	testDatabases.Store(s, database)
}

// testDatabase returns the handle last attached with setTestDatabase.
func (s *Service) testDatabase() *sql.DB {
	database, _ := testDatabases.Load(s)
	return database.(*sql.DB)
}

// callRPCForTest routes a method+params through the namespace router, the
// same path rpc.Server uses for live connections.
func (s *Service) callRPCForTest(ctx context.Context, method string, params json.RawMessage) (any, error) {
	return s.router.Call(ctx, &rpc.Connection{}, method, params)
}

func newWorkspaceAPIStub(t *testing.T, recorder *apiCallRecorder) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		recorder.add(r.Method, r.URL.Path, string(body))
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/orgs/org-1/projects/project-1/workspaces":
			_, _ = w.Write([]byte(apiWorkspaceRecord))
		case r.Method == http.MethodPatch && strings.HasPrefix(r.URL.Path, "/orgs/org-1/projects/project-1/workspaces"):
			_, _ = w.Write([]byte(apiWorkspaceRecord))
		case r.Method == http.MethodGet && r.URL.Path == "/orgs/org-1/nodes":
			_, _ = w.Write([]byte(`{"nodes":[{"id":"node-2","organizationId":"org-1","name":"node-2"}]}`))
		case r.Method == http.MethodGet && r.URL.Path == "/orgs/org-1/projects/project-1/workspaces":
			_, _ = w.Write([]byte(`{"workspaces":[]}`))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)
	return server
}

func apiConfiguredRuntime(server *httptest.Server) *account.Session {
	return account.New(&config.Config{API: config.APIConfig{BaseURL: server.URL, Token: "test-token"}})
}

func openMigratedTestDB(t *testing.T) *sql.DB {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	return database
}

// collectUntil drains the event channel until terminalTopic arrives and
// returns every event collected (including the terminal one). Fails the test
// on timeout so async create goroutines cannot hang the suite.

func newBehaviorHandler(t *testing.T, runtime *account.Session, nodeID string, database *sql.DB) *Service {
	t.Helper()
	s := newTestService(t, runtime, nodeID)
	s.setTestDatabase(database)
	return s
}

func openLocalWorkspace(t *testing.T, services *Service, id string, path string) {
	t.Helper()
	if _, err := services.Open(
		workspace.OpenRequest{ID: id, Path: path, OrgID: "org-1", ProjectID: "project-1"},
	); err != nil {
		t.Fatalf("open workspace %s: %v", id, err)
	}
}

// openTestWorkspace registers a workspace instance at the given path via the
// production open path.

func openFolderWorkspace(t *testing.T, services *Service, id string, path string) {
	t.Helper()
	if _, err := services.Open(workspace.OpenRequest{ID: id, Path: path, Kind: workspace.KindFolder}); err != nil {
		t.Fatalf("open folder workspace %s: %v", id, err)
	}
}

func containsString(list []string, target string) bool {
	for _, item := range list {
		if item == target {
			return true
		}
	}
	return false
}

// newTestService builds a workspace application service for tests with a
// router wired for the workspace/file/git namespaces.

type apiCall struct {
	method string
	path   string
	body   string
}

type apiCallRecorder struct {
	mu    sync.Mutex
	calls []apiCall
}

func (p *tokenUsageRecoveryProbe) StartStartupScan()   {}
func (p *tokenUsageRecoveryProbe) ScanNow(_ string)    {}
func (p *tokenUsageRecoveryProbe) Trigger(_, _ string) {}
func (p *tokenUsageRecoveryProbe) Close()              {}
func (p *tokenUsageRecoveryProbe) RequestRecentRecoveryScan(_ string) {
	now := time.Now().UTC().UnixMilli()
	for agentKind := range p.inFlight {
		p.recoverySinceByAgent[agentKind] = now
		if p.inFlight[agentKind] {
			p.needsRerun[agentKind] = true
		}
	}
}

func installTokenUsageRecoveryProbe(t *testing.T, services *Service) (string, *tokenUsageRecoveryProbe) {
	t.Helper()
	collector := &tokenUsageRecoveryProbe{
		recoverySinceByAgent: make(map[string]int64),
		needsRerun:           make(map[string]bool),
		inFlight:             map[string]bool{"recovery-probe": true},
	}
	services.deps.TokenUsage = collector
	return "recovery-probe", collector
}

// newCloseRoutingTestHandler builds a Service whose local node is workspaceNodeID,
// for tests that exercise how close requests are routed.
func newCloseRoutingTestHandler(t *testing.T, workspaceNodeID string) *Service {
	t.Helper()
	s := newTestHandler(t)
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	if err := workspacestore.NewWorkspaces(database).Create(context.Background(), &workspace.Record{
		ID: "ws-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: workspaceNodeID,
		Kind: workspace.KindWorktree, Status: "active", LocalPath: "/tmp/ws",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	s.setTestDatabase(database)
	// Keep the close-routing test fast: the token-usage scan on close is
	// incidental to the routing decision under test.
	s.deps.TokenUsage = nil
	return s
}

// closeAndCleanUp runs a close to its end in the test goroutine.
func closeAndCleanUp(s *Service, command workspace.CloseCommand) error {
	item, err := s.acceptClose(context.Background(), command)
	if err != nil {
		return err
	}
	_, err = s.cleanUp(context.Background(), item)
	return err
}

type testAgentCleanup struct{ abort, commit func() }

func (c testAgentCleanup) Abort()  { c.abort() }
func (c testAgentCleanup) Commit() { c.commit() }

func openTestManagerStore(t *testing.T) (*Service, *workspacestore.Workspaces) {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	store := workspacestore.NewWorkspaces(database)
	return New(
		Deps{
			WorkspaceStore: store,
			Registry:       instance.NewRegistry(),
			Terminals:      terminal.NewManager(),
		},
	), store
}

func openRenameTestService(t *testing.T) (*Service, *workspacestore.Workspaces) {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	store := workspacestore.NewWorkspaces(database)
	fileSystem := files.NewFS(nil)
	return New(Deps{
		WorkspaceStore: store,
		Registry:       instance.NewRegistry(),
		Files:          fileSystem,
		Git:            git.NewClient(),
		Terminals:      terminal.NewManager(),
	}), store
}

// seedCreateProject makes project-1 of org-1 available with its primary
// checkout on this node at sourcePath.
func seedCreateProject(t *testing.T, s *Service, repoKey string, sourcePath string, owner project.Project) {
	t.Helper()
	owner.ID, owner.OrganizationID, owner.RepoKey = "project-1", "org-1", &repoKey
	s.deps.Project = func(_ context.Context, projectID string) (project.Project, bool, error) {
		return owner, projectID == owner.ID, nil
	}
	if err := s.deps.WorkspaceStore.Create(context.Background(), &workspace.Record{
		ID: "project-1-primary", OrganizationID: owner.OrganizationID, ProjectID: owner.ID, NodeID: s.deps.NodeID,
		Kind: workspace.KindPrimary, Status: workspace.StatusActive, LocalPath: sourcePath,
	}); err != nil {
		t.Fatalf("seed primary workspace: %v", err)
	}
}
