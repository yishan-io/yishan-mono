package service

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
	"yishan/apps/cli/internal/account"
	eventbus "yishan/apps/cli/internal/events"
	domainlocaltask "yishan/apps/cli/internal/localtask"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/contextlink"
	workspacestore "yishan/apps/cli/internal/workspace/store"
	"yishan/apps/cli/internal/workspace/worktree"
)

func TestCreateLocalNode_EventSequence(t *testing.T) {
	root := t.TempDir()
	sourceRepo := filepath.Join(root, "src-repo")
	initTestGitRepoWithCommit(t, sourceRepo)

	var recorder apiCallRecorder
	apiServer := newWorkspaceAPIStub(t, &recorder)
	s := newBehaviorHandler(t, apiConfiguredRuntime(apiServer), "node-1", openMigratedTestDB(t))
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	worktreePath, err := worktree.DefaultPath("owner/repo", "feature-seq")
	if err != nil {
		t.Fatalf("DefaultWorktreePath: %v", err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(worktreePath) })

	seedCreateProject(t, s, "owner/repo", sourceRepo, project.Project{})
	raw, err := json.Marshal(map[string]any{
		"id": "ws-seq-1", "organizationId": "org-1", "projectId": "project-1",
		"workspaceName": "feature-seq",
		"branch":        "feature-seq", "sourceBranch": "main",
	})
	if err != nil {
		t.Fatalf("marshal create params: %v", err)
	}

	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceCreate, raw)
	if err != nil {
		t.Fatalf("handleWorkspaceCreate: %v", err)
	}
	pending, ok := result.(rpc.WorkspaceCreateResult)
	if !ok || pending.Status != "pending" || pending.ID != "ws-seq-1" {
		t.Fatalf("create result = %#v, want {id: ws-seq-1, status: pending}", result)
	}

	events := collectUntil(t, eventCh, "workspace.create.completed", 30*time.Second)

	// Documented sequence (see file header): created → started → steps → updated → complete → completed.
	assertTopicSequence(t, events, []string{
		"workspace.snapshot.changed", // change:"created"
		"workspace.create.started",
		"workspace.create.progress",  // worktree running
		"workspace.create.progress",  // worktree completed
		"workspace.create.progress",  // context running
		"workspace.create.progress",  // context skipped
		"workspace.create.progress",  // setup running
		"workspace.create.progress",  // setup skipped
		"workspace.snapshot.changed", // change:"updated" (finalize)
		"workspace.create.progress",  // complete completed
		"workspace.create.completed",
	})

	started := decodeCreateStartedEvent(t, findTopic(events, "workspace.create.started"))
	if started.WorkspaceID != "ws-seq-1" || started.NodeID != "node-1" {
		t.Fatalf("createStarted = %#v, want workspaceId ws-seq-1 nodeId node-1", started)
	}

	progress := decodeProgressEvents(t, events)
	if want := []string{
		"worktree:running", "worktree:completed",
		"context:running", "context:skipped",
		"setup:running", "setup:skipped",
		"complete:completed",
	}; !reflect.DeepEqual(progressStepSequence(progress), want) {
		t.Fatalf("progress steps = %v, want %v", progressStepSequence(progress), want)
	}

	completed := findTopic(events, "workspace.create.completed")
	completedPayload, ok := completed.Payload.(map[string]any)
	if !ok || completedPayload["workspaceId"] != "ws-seq-1" {
		t.Fatalf("workspaceCreateCompleted payload = %#v, want workspaceId ws-seq-1", completed.Payload)
	}
	createdPath, _ := completedPayload["worktreePath"].(string)
	if createdPath == "" {
		t.Fatalf("workspaceCreateCompleted payload missing worktreePath: %#v", completed.Payload)
	}
	if _, statErr := os.Stat(createdPath); statErr != nil {
		t.Fatalf("worktree missing after create: %v", statErr)
	}

	// api-service is never written: workspace records are local only.
	if recorder.count(http.MethodPost, "/projects/project-1/workspaces") != 0 {
		t.Fatalf("workspace records are local; expected no api-service create, got %v", recorder.snapshot())
	}
	if recorder.count(http.MethodPatch, "/workspaces/ws-seq-1") != 0 {
		t.Fatalf("workspace records are local; expected no api-service update, got %v", recorder.snapshot())
	}

	// Local record changes: SQLite row provisioning → active with localPath.
	store := s.deps.WorkspaceStore
	row, err := store.Get(context.Background(), "ws-seq-1")
	if err != nil {
		t.Fatalf("get persisted workspace: %v", err)
	}
	if row.Status != "active" || row.LocalPath != createdPath {
		t.Fatalf("persisted workspace = %#v, want status active localPath %q", row, createdPath)
	}

	// In-memory runtime record.
	ws, ok := s.deps.Registry.Get("ws-seq-1")
	if !ok || ws.State != workspace.StateActive {
		t.Fatalf("manager workspace = %#v, ok %v; want active", ws, ok)
	}
}

// TestCreateLocalNode_WorktreeStepFailureRollsBack covers the earliest
// rollback: the worktree step fails (source dir is not a git repo), the local
// provisioning row and the cloud record must be closed, and a failed event is
// published.
func TestCreateLocalNode_WorktreeStepFailureRollsBack(t *testing.T) {
	var recorder apiCallRecorder
	apiServer := newWorkspaceAPIStub(t, &recorder)
	database := openMigratedTestDB(t)
	s := newBehaviorHandler(t, apiConfiguredRuntime(apiServer), "node-1", database)
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	nonGitSource := t.TempDir() // exists but is not a git repo → worktree step fails

	seedCreateProject(t, s, "owner/repo", nonGitSource, project.Project{})
	raw, err := json.Marshal(map[string]any{
		"id": "ws-fail-1", "organizationId": "org-1", "projectId": "project-1",
		"workspaceName": "feature-fail",
		"branch":        "feature-fail", "sourceBranch": "main",
	})
	if err != nil {
		t.Fatalf("marshal create params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceCreate, raw); err != nil {
		t.Fatalf("handleWorkspaceCreate: %v", err)
	}

	events := collectUntil(t, eventCh, "workspace.create.failed", 20*time.Second)

	assertTopicSequence(t, events, []string{
		"workspace.snapshot.changed", // change:"created"
		"workspace.create.started",
		"workspace.create.progress", // worktree running
		"workspace.create.progress", // worktree failed
		"workspace.create.progress", // complete failed
		"workspace.create.failed",
	})

	// No api-service record to close (records are local only).
	statuses := recorder.closeStatuses()
	if len(statuses) != 0 {
		t.Fatalf("workspace records are local; expected no api-service close, got %v", statuses)
	}
	if recorder.count(http.MethodPost, "/projects/project-1/workspaces") != 0 {
		t.Fatalf("workspace records are local; expected no api-service create, got %v", recorder.snapshot())
	}

	// Local row closed.
	row, err := workspacestore.NewWorkspaces(database).Get(context.Background(), "ws-fail-1")
	if err != nil {
		t.Fatalf("get persisted workspace: %v", err)
	}
	if row.Status != "closed" {
		t.Fatalf("persisted status = %q, want closed", row.Status)
	}
	if len(s.deps.Registry.List()) != 0 {
		t.Fatalf("expected no manager runtime records after failed create, got %v", s.deps.Registry.List())
	}
}

// TestCreateLocalNode_ContextStepFailureRollsBackWorktree covers the rollback
// after a completed step: the worktree step succeeds, the context step fails
// (the context dir path is blocked by a regular file), and the partially
// created worktree must be cleaned up.
func TestCreateLocalNode_ContextStepFailureRollsBackWorktree(t *testing.T) {
	root := t.TempDir()
	// The context and worktree paths are under the home directory.
	t.Setenv("HOME", filepath.Join(root, "home"))
	t.Setenv("YISHAN_HOME", "")
	sourceRepo := filepath.Join(root, "src-repo")
	initTestGitRepoWithCommit(t, sourceRepo)

	var recorder apiCallRecorder
	apiServer := newWorkspaceAPIStub(t, &recorder)
	database := openMigratedTestDB(t)
	s := newBehaviorHandler(t, apiConfiguredRuntime(apiServer), "node-1", database)
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	// Block the context dir path with a regular file so ensureContextLink's
	// MkdirAll fails deterministically.
	blockedContextPath, err := contextlink.DefaultPath("owner/ctxfail")
	if err != nil {
		t.Fatalf("DefaultContextPath: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(blockedContextPath), 0o755); err != nil {
		t.Fatalf("mkdir context parent: %v", err)
	}
	if err := os.WriteFile(blockedContextPath, []byte("block"), 0o644); err != nil {
		t.Fatalf("write blocking context file: %v", err)
	}

	worktreePath, err := worktree.DefaultPath("owner/ctxfail", "feature-ctxfail")
	if err != nil {
		t.Fatalf("DefaultWorktreePath: %v", err)
	}

	seedCreateProject(t, s, "owner/ctxfail", sourceRepo, project.Project{ContextEnabled: true})
	raw, err := json.Marshal(map[string]any{
		"id": "ws-ctxfail", "organizationId": "org-1", "projectId": "project-1",
		"workspaceName": "feature-ctxfail",
		"branch":        "feature-ctxfail", "sourceBranch": "main",
	})
	if err != nil {
		t.Fatalf("marshal create params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceCreate, raw); err != nil {
		t.Fatalf("handleWorkspaceCreate: %v", err)
	}

	events := collectUntil(t, eventCh, "workspace.create.failed", 30*time.Second)

	assertTopicSequence(t, events, []string{
		"workspace.snapshot.changed", // change:"created"
		"workspace.create.started",
		"workspace.create.progress", // worktree running
		"workspace.create.progress", // worktree completed
		"workspace.create.progress", // context running
		"workspace.create.progress", // context failed
		"workspace.create.progress", // complete failed
		"workspace.create.failed",
	})

	// The partially created worktree and its branch are removed on rollback.
	if _, statErr := os.Stat(worktreePath); !os.IsNotExist(statErr) {
		t.Fatalf("worktree still exists after failed create: %v", statErr)
	}

	statuses := recorder.closeStatuses()
	if len(statuses) != 0 {
		t.Fatalf("workspace records are local; expected no api-service close, got %v", statuses)
	}
	row, err := workspacestore.NewWorkspaces(database).Get(context.Background(), "ws-ctxfail")
	if err != nil {
		t.Fatalf("get persisted workspace: %v", err)
	}
	if row.Status != "closed" {
		t.Fatalf("persisted status = %q, want closed", row.Status)
	}
}

// TestCreateLocalNode_SetupHookWarningCompletes records that a failing setup
// hook is a WARNING, not a rollback: the create still completes and the
// worktree stays.
func TestCreateLocalNode_SetupHookWarningCompletes(t *testing.T) {
	root := t.TempDir()
	sourceRepo := filepath.Join(root, "src-repo")
	initTestGitRepoWithCommit(t, sourceRepo)

	database := openMigratedTestDB(t)
	s := newBehaviorHandler(t, nil, "node-1", database)
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	worktreePath, err := worktree.DefaultPath("owner/warnrepo", "feature-warn")
	if err != nil {
		t.Fatalf("DefaultWorktreePath: %v", err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(worktreePath) })

	seedCreateProject(t, s, "owner/warnrepo", sourceRepo, project.Project{SetupScript: "false"})
	raw, err := json.Marshal(map[string]any{
		"id": "ws-warn", "organizationId": "org-1", "projectId": "project-1",
		"workspaceName": "feature-warn",
		"branch":        "feature-warn", "sourceBranch": "main",
	})
	if err != nil {
		t.Fatalf("marshal create params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceCreate, raw); err != nil {
		t.Fatalf("handleWorkspaceCreate: %v", err)
	}

	events := collectUntil(t, eventCh, "workspace.create.completed", 30*time.Second)

	progress := decodeProgressEvents(t, events)
	if want := []string{
		"worktree:running", "worktree:completed",
		"context:running", "context:skipped",
		"setup:running", "setup:warning",
		"complete:completed",
	}; !reflect.DeepEqual(progressStepSequence(progress), want) {
		t.Fatalf("progress steps = %v, want %v", progressStepSequence(progress), want)
	}
	if lifecycle := lifecycleTopicNames(events); containsString(lifecycle, "workspace.create.failed") {
		t.Fatalf("setup hook failure must not publish workspaceCreateFailed: %v", lifecycle)
	}
	if _, statErr := os.Stat(worktreePath); statErr != nil {
		t.Fatalf("worktree missing after warning create: %v", statErr)
	}
	row, err := workspacestore.NewWorkspaces(database).Get(context.Background(), "ws-warn")
	if err != nil || row.Status != "active" {
		t.Fatalf("persisted workspace = %#v, err %v; want status active", row, err)
	}
}

// TestCreateLocalNode_CompletesWhenCloudUnavailable records that cloud record
// writes are best-effort: an unreachable API must not fail a local create —
// the local SQLite row stays authoritative and the create completes.
func TestCreateLocalNode_CompletesWhenCloudUnavailable(t *testing.T) {
	root := t.TempDir()
	sourceRepo := filepath.Join(root, "src-repo")
	initTestGitRepoWithCommit(t, sourceRepo)

	database := openMigratedTestDB(t)
	unreachableRuntime := account.New(
		&config.Config{API: config.APIConfig{BaseURL: "http://127.0.0.1:1", Token: "test-token"}},
	)
	s := newBehaviorHandler(t, unreachableRuntime, "node-1", database)
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	worktreePath, err := worktree.DefaultPath("owner/unreachable", "feature-unreachable")
	if err != nil {
		t.Fatalf("DefaultWorktreePath: %v", err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(worktreePath) })

	seedCreateProject(t, s, "owner/unreachable", sourceRepo, project.Project{})
	raw, err := json.Marshal(map[string]any{
		"id": "ws-unreachable", "organizationId": "org-1", "projectId": "project-1",
		"workspaceName": "feature-unreachable",
		"branch":        "feature-unreachable", "sourceBranch": "main",
	})
	if err != nil {
		t.Fatalf("marshal create params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceCreate, raw); err != nil {
		t.Fatalf("handleWorkspaceCreate: %v", err)
	}

	events := collectUntil(t, eventCh, "workspace.create.completed", 30*time.Second)
	if lifecycle := lifecycleTopicNames(events); containsString(lifecycle, "workspace.create.failed") {
		t.Fatalf("cloud write failures must not fail the create: %v", lifecycle)
	}
	if _, statErr := os.Stat(worktreePath); statErr != nil {
		t.Fatalf("worktree missing after create: %v", statErr)
	}
	row, err := workspacestore.NewWorkspaces(database).Get(context.Background(), "ws-unreachable")
	if err != nil || row.Status != "active" {
		t.Fatalf("persisted workspace = %#v, err %v; want status active", row, err)
	}
	if _, ok := s.deps.Registry.Get("ws-unreachable"); !ok {
		t.Fatal("manager workspace missing")
	}
}

func TestCreateLocalTask_LinksBeforeCreateAcceptance(t *testing.T) {
	root := t.TempDir()
	sourceRepo := filepath.Join(root, "src-repo")
	initTestGitRepoWithCommit(t, sourceRepo)

	var linkedTaskID, linkedWorkspaceID string
	s := newBehaviorHandler(t, nil, "node-1", openMigratedTestDB(t))
	s.deps.LinkLocalTaskWorkspace = func(_ context.Context, taskID string, workspaceID string) error {
		linkedTaskID, linkedWorkspaceID = taskID, workspaceID
		return nil
	}

	seedCreateProject(t, s, "owner/repo", sourceRepo, project.Project{})
	raw := json.RawMessage(
		`{"id":"ws-task-link","localTaskId":"task-1","organizationId":"org-1","projectId":"project-1","workspaceName":"task-link","branch":"task-link","sourceBranch":"main","taskRun":{"agentKind":"pi","prompt":"Implement task"}}`,
	)
	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceCreate, raw)
	if err != nil {
		t.Fatalf("workspace create: %v", err)
	}
	accepted, ok := result.(rpc.WorkspaceCreateResult)
	if !ok || accepted.WorkspaceName != "task-link" || accepted.Branch != "task-link" {
		t.Fatalf("create acceptance = %#v, want resolved workspaceName and branch", result)
	}
	if linkedTaskID != "task-1" || linkedWorkspaceID != "ws-task-link" {
		t.Fatalf("link = (%q, %q), want (task-1, ws-task-link)", linkedTaskID, linkedWorkspaceID)
	}
}

func TestCreateLocalTask_ProvisionFailureUnlinksWorkspace(t *testing.T) {
	database := openMigratedTestDB(t)
	taskRepository := localtaskstore.NewTasks(database)
	if _, err := taskRepository.Create(context.Background(), domainlocaltask.Task{
		ID: "task-1", Title: "Task", Status: domainlocaltask.StatusNew, Priority: domainlocaltask.PriorityMedium,
	}); err != nil {
		t.Fatalf("create local task: %v", err)
	}
	localTaskSvc := domainlocaltask.NewService(domainlocaltask.Deps{
		TaskStore: taskRepository, WorkspaceLookup: workspacestore.NewWorkspaces(database),
	})
	s := newBehaviorHandler(t, nil, "node-1", database)
	s.deps.LinkLocalTaskWorkspace = func(ctx context.Context, taskID string, workspaceID string) error {
		_, err := localTaskSvc.LinkWorkspace(
			ctx,
			domainlocaltask.LinkWorkspaceParams{TaskID: taskID, WorkspaceID: workspaceID},
		)
		return err
	}
	s.deps.UnlinkLocalTaskWorkspace = localTaskSvc.UnlinkWorkspaceAssociations
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	seedCreateProject(t, s, "owner/repo", t.TempDir(), project.Project{})
	raw := json.RawMessage(
		`{"id":"ws-task-fail","localTaskId":"task-1","organizationId":"org-1","projectId":"project-1","workspaceName":"task-fail","branch":"task-fail","sourceBranch":"main"}`,
	)
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceCreate, raw); err != nil {
		t.Fatalf("workspace create: %v", err)
	}
	collectUntil(t, eventCh, "workspace.create.failed", 20*time.Second)
	failedTask, err := taskRepository.Get(context.Background(), "task-1")
	if err != nil {
		t.Fatalf("get local task: %v", err)
	}
	if failedTask.HasActiveWorkspace {
		t.Fatal("failed provisioning retained an active Local Task workspace association")
	}
}

func TestCreateCompleted_TaskRunFields(t *testing.T) {
	cases := []struct {
		name     string
		followUp CreateFollowUp
		fields   map[string]any
	}{
		{name: "no follow-up"},
		{name: "no task run", followUp: completedTaskRun{}},
		{
			name:     "failed",
			followUp: completedTaskRun{Status: "failed"},
			fields:   map[string]any{"taskRunStatus": "failed"},
		},
		{
			name:     "started",
			followUp: completedTaskRun{Status: "started", SessionID: "task-ws", Title: "Task: investigate"},
			fields: map[string]any{
				"taskRunStatus": "started", "taskRunSessionId": "task-ws", "taskRunTitle": "Task: investigate",
			},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hub := eventbus.NewHub()
			id, events := hub.Subscribe()
			defer hub.Unsubscribe(id)
			svc := New(Deps{Events: hub, CreateFollowUp: tc.followUp})
			plan := workspace.CreatePlan{LocalCreate: &workspace.CreateRequest{}}
			svc.publishCreateCompleted(plan, workspace.Workspace{ID: "ws", Path: "/worktree"})
			got := collectUntil(t, events, eventbus.TopicWorkspaceCreateCompleted, time.Second)[0]
			want := map[string]any{"workspaceId": "ws", "worktreePath": "/worktree", "lifecycleScriptWarnings": []any{}}
			for key, value := range tc.fields {
				want[key] = value
			}
			if !reflect.DeepEqual(got.Payload, want) {
				t.Fatalf("completion payload = %#v, want %#v", got.Payload, want)
			}
		})
	}
}

type completedTaskRun workspace.TaskRunResult

func (result completedTaskRun) AfterCreate(workspace.CreatePlan, workspace.Workspace) workspace.TaskRunResult {
	return workspace.TaskRunResult(result)
}
