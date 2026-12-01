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
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
	"yishan/apps/cli/internal/account"
	modellist "yishan/apps/cli/internal/agent/catalog"
	nodeagent "yishan/apps/cli/internal/agent/pi/chat"
	agentmanager "yishan/apps/cli/internal/agent/pi/chat/process"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
	term "yishan/apps/cli/internal/terminal"
	usageservice "yishan/apps/cli/internal/tokenusage/service"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspaceprtracker "yishan/apps/cli/internal/workspace/pr"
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

func newTestServiceWithAgent(t *testing.T, runtime *account.Session, nodeID string) (*Service, *nodeagent.Service) {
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
) (*Service, *nodeagent.Service) {
	t.Helper()
	root := t.TempDir()
	events := eventbus.NewHub()
	filesService := files.NewFS(nil)
	registry := instance.NewRegistry()
	gitService := git.NewClient()
	terminals := term.NewManager()
	prTracker := workspaceprtracker.New(workspaceprtracker.TrackerDeps{
		Instances: registry,
		Git:       gitService,
		OnPullRequestUpdated: func(event workspaceprtracker.UpdatedEvent) {
			workspaceprtracker.PublishUpdated(events, event)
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

	var agentSvc *nodeagent.Service
	svc := New(Deps{
		Registry:       registry,
		Files:          filesService,
		Git:            gitService,
		Terminals:      terminals,
		Events:         events,
		Watchers:       watchers,
		PRTracker:      prTracker,
		NodeID:         nodeID,
		LogFilePath:    filepath.Join(root, "daemon.log"),
		ServerCtx:      context.Background(),
		CreateFollowUp: agentSvc,
		Usage:          usageservice.NewUsageTracker(),
	})
	agentSvc = nodeagent.NewService(nodeagent.Deps{
		Workspace:         svc,
		AgentMgr:          agentmanager.NewManager(),
		ModelList:         modellist.NewService(),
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

func newTestHandlerWithInspectResolver(
	t *testing.T,
	inspectResolver func(context.Context, string) (git.InspectResult, error),
) *Service {
	t.Helper()
	return newTestServiceWithInspectResolver(t, nil, "node-1", inspectResolver)
}

// testDatabases remembers the raw handle behind a test service's store, for
// tests that seed or inspect tables the store does not expose.
var testDatabases sync.Map

// setTestDatabase attaches the local SQLite handle to the service by building
// its workspace store on it.
func (s *Service) setTestDatabase(database *sql.DB) {
	s.deps.WorkspaceStore = workspacestore.NewWorkspaces(database)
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

// expectNoEvent fails when an event arrives within the wait window.
func expectNoEvent(t *testing.T, events <-chan eventbus.Event, wait time.Duration) {
	t.Helper()
	select {
	case event := <-events:
		t.Fatalf("expected no event, got topic %q", event.Topic)
	case <-time.After(wait):
	}
}

var lifecycleEventTopics = map[string]bool{
	"workspace.snapshot.changed": true,
	"workspace.create.started":   true,
	"workspace.create.progress":  true,
	"workspace.create.completed": true,
	"workspace.create.failed":    true,
	"workspace.state.changed":    true,
}
