package automation_test

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	domain "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/automation/actions/delegation"
	"yishan/apps/cli/internal/automation/actions/runagent"
	"yishan/apps/cli/internal/eventhub"
	eventhubstore "yishan/apps/cli/internal/eventhub/store"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
	"yishan/apps/cli/internal/rpc"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

type testClock struct {
	mu  sync.Mutex
	now time.Time
}

func (clock *testClock) Now() time.Time {
	clock.mu.Lock()
	defer clock.mu.Unlock()
	return clock.now
}

// testHarness runs the automation service on a real database and event
// hub, with a fake agent.
type testHarness struct {
	svc       *domain.Service
	hub       *eventhub.Hub
	store     *eventhubstore.Hub
	database  *sql.DB
	clock     *testClock
	refreshes int
	mu        sync.Mutex
	agentRuns []string
	delegated []delegation.Request
	// hooks are the webhooks that exist.
	hooks   []string
	changes []string
	// gitHubRepo is the GitHub repository of every project.
	gitHubRepo string
}

func newHarness(t *testing.T) *testHarness {
	t.Helper()
	database := openDatabase(t)
	h := &testHarness{
		hooks: []string{"hook-1", "hook-2"}, database: database, store: eventhubstore.NewHub(database),
		clock: &testClock{now: time.Date(2026, 11, 28, 10, 0, 30, 0, time.UTC)},
	}
	workspaces := workspacestore.NewWorkspaces(database)
	h.hub = eventhub.New(eventhub.Deps{
		Store: h.store, NodeID: "node-1", Now: h.clock.Now, Filters: domain.Filters,
		Changed: func(string) { h.record(domain.ChangeRun) },
		Actions: map[string]eventhub.Action{
			runagent.Kind: runagent.New(runagent.Deps{
				RunAgent: h.runAgent,
				ProjectPath: func(ctx context.Context, projectID string) string {
					primary, found, err := workspaces.Primary(ctx, projectID, "node-1")
					if err != nil || !found {
						return ""
					}
					return primary.LocalPath
				},
			}),
			delegation.Kind: delegation.New(delegation.Deps{Create: h.delegate}),
		},
	})
	t.Cleanup(h.hub.Close)
	h.svc = domain.NewService(domain.Deps{
		Store: h.store, NodeID: "node-1", Now: h.clock.Now, Ingest: h.hub.Ingest,
		ProjectExists: projectExists(projectstore.NewProjects(database)),
		HookExists: func(_ context.Context, id string) (bool, error) {
			return slices.Contains(h.hooks, id), nil
		},
		GitHubRepo:      func(context.Context, string) (string, error) { return h.gitHubRepo, nil },
		ScheduleChanged: func() { h.refreshes++ },
		Changed:         func(_ string, change string) { h.record(change) },
	})
	return h
}

func openDatabase(t *testing.T) *sql.DB {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	prefix := "PROJ"
	if err := projectstore.NewProjects(database).Create(context.Background(),
		project.Project{ID: "project-1", Name: "Project", SourceType: "unknown", TaskPrefix: &prefix},
		&project.PrimaryWorkspaceInput{ID: "primary-1", NodeID: "node-1", LocalPath: t.TempDir()}); err != nil {
		t.Fatalf("seed project: %v", err)
	}
	return database
}

func projectExists(projects *projectstore.Projects) func(context.Context, string) (bool, error) {
	return func(ctx context.Context, projectID string) (bool, error) {
		_, err := projects.Get(ctx, projectID)
		if errors.Is(err, project.ErrNotFound) {
			return false, nil
		}
		return err == nil, err
	}
}

func (h *testHarness) record(change string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.changes = append(h.changes, change)
}

// runAgent fakes the agent by prompt: "fail" fails with partial output,
// "slow" waits for ctx to end, "session" reports a session, "unavailable"
// has no agent; others succeed.
func (h *testHarness) runAgent(ctx context.Context, req runagent.Request) (runagent.Output, error) {
	h.mu.Lock()
	h.agentRuns = append(h.agentRuns, req.AgentKind+":"+req.Prompt+"@"+req.ProjectPath)
	h.mu.Unlock()
	switch req.Prompt {
	case "fail":
		return runagent.Output{Output: "partial"}, errors.New("exit status 1")
	case "slow":
		<-ctx.Done()
		return runagent.Output{Output: "so far", SessionID: "session-" + req.RunID}, ctx.Err()
	case "unavailable":
		return runagent.Output{}, fmt.Errorf("run: %w", runagent.ErrUnavailable)
	case "session":
		return runagent.Output{Output: "done", SessionID: "session-" + req.RunID}, nil
	}
	return runagent.Output{Output: "done"}, nil
}

// delegate fakes the new workspace of a delegate action.
func (h *testHarness) delegate(_ context.Context, req delegation.Request) (delegation.Created, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.delegated = append(h.delegated, req)
	return delegation.Created{WorkspaceID: "workspace-1", SessionID: "session-1", TaskRunStatus: "started"}, nil
}

// spec is the short form of a create request: a schedule trigger and an
// agent_run action.
type spec struct {
	ProjectID, NodeID, Name, Prompt, Cron, Timezone, CatchUp, AgentKind string
	Model, Command                                                      *string
	TimeoutSeconds                                                      int
}

func (sp spec) params() rpc.AutomationCreateParams {
	if sp.ProjectID == "" {
		sp.ProjectID = "project-1"
	}
	return rpc.AutomationCreateParams{
		ProjectID: sp.ProjectID, NodeID: sp.NodeID, Name: sp.Name,
		Trigger: rpc.AutomationTriggerInput{Source: "schedule", Schedule: &rpc.AutomationSchedule{
			CronExpression: sp.Cron, Timezone: sp.Timezone, CatchUp: sp.CatchUp,
		}},
		Action: rpc.AutomationActionInput{Kind: "agent_run", AgentRun: &rpc.AutomationAgentRun{
			AgentKind: sp.AgentKind, Prompt: sp.Prompt, Model: sp.Model, Command: sp.Command,
			TimeoutSeconds: sp.TimeoutSeconds,
		}},
	}
}

func (h *testHarness) create(t *testing.T, sp spec) domain.Automation {
	t.Helper()
	result, err := h.svc.Create(context.Background(), sp.params())
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	return result
}

// runOnce runs automation manually and waits for the run to finish.
func runOnce(t *testing.T, h *testHarness, automation domain.Automation) domain.Run {
	t.Helper()
	started, err := h.svc.RunNow(context.Background(), rpc.AutomationRefParams{AutomationID: automation.ID})
	if err != nil {
		t.Fatalf("run now: %v", err)
	}
	return waitForRun(t, h, automation.ID, started.Run.ID)
}

// waitForRun waits until the run of automationID with runID has finished.
func waitForRun(t *testing.T, h *testHarness, automationID, runID string) domain.Run {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		runs, err := h.svc.ListRuns(context.Background(), rpc.AutomationListRunsParams{AutomationID: automationID})
		if err != nil {
			t.Fatalf("list runs: %v", err)
		}
		for _, run := range runs {
			if run.ID == runID && run.FinishedAt != nil {
				return run
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("run %s did not finish: %#v", runID, runs)
		}
		time.Sleep(5 * time.Millisecond)
	}
}
