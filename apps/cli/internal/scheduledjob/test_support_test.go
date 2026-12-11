package scheduledjob_test

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/eventhub/agentaction"
	eventhubstore "yishan/apps/cli/internal/eventhub/store"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
	"yishan/apps/cli/internal/rpc"
	domain "yishan/apps/cli/internal/scheduledjob"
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

// testHarness runs the scheduled job service on a real database and event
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
	changes   []string
}

func newHarness(t *testing.T) *testHarness {
	t.Helper()
	database := openDatabase(t)
	h := &testHarness{
		database: database, store: eventhubstore.NewHub(database),
		clock: &testClock{now: time.Date(2026, 11, 28, 10, 0, 30, 0, time.UTC)},
	}
	workspaces := workspacestore.NewWorkspaces(database)
	h.hub = eventhub.New(eventhub.Deps{
		Store: h.store, NodeID: "node-1", Now: h.clock.Now, Changed: func(string) { h.record(domain.ChangeRun) },
		Actions: map[string]eventhub.Action{agentaction.Kind: agentaction.New(agentaction.Deps{
			RunAgent: h.runAgent,
			ProjectPath: func(ctx context.Context, projectID string) string {
				primary, found, err := workspaces.Primary(ctx, projectID, "node-1")
				if err != nil || !found {
					return ""
				}
				return primary.LocalPath
			},
		})},
	})
	t.Cleanup(h.hub.Close)
	h.svc = domain.NewService(domain.Deps{
		Store: h.store, NodeID: "node-1", Now: h.clock.Now, Ingest: h.hub.Ingest,
		ProjectExists:   projectExists(projectstore.NewProjects(database)),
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
func (h *testHarness) runAgent(ctx context.Context, req agentaction.Request) (agentaction.Output, error) {
	h.mu.Lock()
	h.agentRuns = append(h.agentRuns, req.AgentKind+":"+req.Prompt+"@"+req.ProjectPath)
	h.mu.Unlock()
	switch req.Prompt {
	case "fail":
		return agentaction.Output{Output: "partial"}, errors.New("exit status 1")
	case "slow":
		<-ctx.Done()
		return agentaction.Output{Output: "so far", SessionID: "session-" + req.RunID}, ctx.Err()
	case "unavailable":
		return agentaction.Output{}, fmt.Errorf("run: %w", agentaction.ErrUnavailable)
	case "session":
		return agentaction.Output{Output: "done", SessionID: "session-" + req.RunID}, nil
	}
	return agentaction.Output{Output: "done"}, nil
}

func (h *testHarness) create(t *testing.T, req rpc.ScheduledJobCreateParams) domain.Job {
	t.Helper()
	if req.ProjectID == "" {
		req.ProjectID = "project-1"
	}
	result, err := h.svc.Create(context.Background(), req)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	return result
}

// runOnce runs job manually and waits for the run to finish.
func runOnce(t *testing.T, h *testHarness, job domain.Job) domain.Run {
	t.Helper()
	if _, err := h.svc.RunNow(context.Background(), rpc.ScheduledJobRefParams{JobID: job.ID}); err != nil {
		t.Fatalf("run now: %v", err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for {
		runs, err := h.svc.ListRuns(context.Background(), rpc.ScheduledJobListRunsParams{JobID: job.ID, Limit: 1})
		if err != nil || len(runs) != 1 {
			t.Fatalf("list runs: %v %#v", err, runs)
		}
		if runs[0].FinishedAt != nil {
			return runs[0]
		}
		if time.Now().After(deadline) {
			t.Fatalf("run did not finish: %#v", runs[0])
		}
		time.Sleep(5 * time.Millisecond)
	}
}
