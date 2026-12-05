package scheduledjob_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
	domain "yishan/apps/cli/internal/scheduledjob"
	scheduledjobstore "yishan/apps/cli/internal/scheduledjob/store"
)

type testClock struct{ now time.Time }

func (clock *testClock) Now() time.Time { return clock.now }

type testHarness struct {
	svc       *domain.Service
	database  *sql.DB
	clock     *testClock
	launched  []domain.Claim
	refreshes int
	agentRuns []string
	changes   []string
	mu        sync.Mutex
}

func newHarness(t *testing.T) *testHarness {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	harness := &testHarness{database: database, clock: &testClock{now: time.Date(2026, 11, 28, 10, 0, 30, 0, time.UTC)}}
	prefix, projectPath := "PROJ", t.TempDir()
	if err := projectstore.NewProjects(database).Create(context.Background(),
		project.Project{
			ID:         "project-1",
			Name:       "Project",
			SourceType: "unknown",
			TaskPrefix: &prefix,
		},
		&project.PrimaryWorkspaceInput{ID: "primary-1", NodeID: "node-1", LocalPath: projectPath}); err != nil {
		t.Fatalf("seed project: %v", err)
	}
	projects := projectstore.NewProjects(database)
	workspaces := workspacestore.NewWorkspaces(database)
	harness.svc = domain.NewService(domain.Deps{
		Store: scheduledjobstore.NewJobs(database), NodeID: "node-1", Now: harness.clock.Now,
		ProjectExists: func(ctx context.Context, projectID string) (bool, error) {
			_, err := projects.Get(ctx, projectID)
			if errors.Is(err, project.ErrNotFound) {
				return false, nil
			}
			return err == nil, err
		},
		ProjectPath: func(ctx context.Context, projectID string) string {
			primary, found, err := workspaces.Primary(ctx, projectID, "node-1")
			if err != nil || !found {
				return ""
			}
			return primary.LocalPath
		},
		RunAgent:        harness.runAgent,
		ScheduleChanged: func() { harness.refreshes++ },
		Changed: func(jobID, change string) {
			harness.mu.Lock()
			defer harness.mu.Unlock()
			harness.changes = append(harness.changes, change)
		},
		LaunchRun: func(claim domain.Claim) { harness.launched = append(harness.launched, claim) },
	})
	return harness
}

// runAgent fakes the agent by prompt: "fail" fails with partial output,
// "slow" waits for ctx to end, "session" reports a session, "unavailable"
// has no agent; others succeed.
func (h *testHarness) runAgent(ctx context.Context, req domain.AgentRequest) (domain.AgentRun, error) {
	h.mu.Lock()
	h.agentRuns = append(h.agentRuns, req.AgentKind+":"+req.Prompt+"@"+req.ProjectPath)
	h.mu.Unlock()
	switch req.Prompt {
	case "fail":
		return domain.AgentRun{Output: "partial"}, errors.New("exit status 1")
	case "slow":
		<-ctx.Done()
		return domain.AgentRun{Output: "so far", SessionID: "session-" + req.RunID}, ctx.Err()
	case "unavailable":
		return domain.AgentRun{}, fmt.Errorf("run: %w", domain.ErrAgentUnavailable)
	case "session":
		return domain.AgentRun{Output: "done", SessionID: "session-" + req.RunID}, nil
	}
	return domain.AgentRun{Output: "done"}, nil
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

func TestRegister_RegistersTypedScheduledJobMethods(t *testing.T) {
	router := rpc.NewRouter()
	var service *domain.Service
	service.Register(router)
	methods := router.Methods()
	if len(methods) != 8 {
		t.Fatalf("registered methods = %d, want 8", len(methods))
	}
	for _, method := range methods {
		if method.Params == nil || method.Result == nil {
			t.Fatalf("missing types for %s: %+v", method.Name, method)
		}
		_, err := router.Call(context.Background(), nil, method.Name, json.RawMessage(`{`))
		if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Fatalf("%s malformed params: %v", method.Name, err)
		}
	}
}

func TestRegisteredUpdate_PreservesNullableFields(t *testing.T) {
	h := newHarness(t)
	original, changed := "original", "changed"
	job := h.create(t, rpc.ScheduledJobCreateParams{
		Name: "Job", Prompt: "p", CronExpression: "0 9 * * *", Model: &original, Command: &original,
	})
	router := rpc.NewRouter()
	h.svc.Register(router)
	for _, test := range []struct {
		fields string
		want   *string
	}{
		{`"name":"renamed"`, &original},
		{`"model":"changed","command":"changed"`, &changed},
		{`"model":null,"command":null`, nil},
	} {
		t.Run(test.fields, func(t *testing.T) {
			payload := `{"jobId":"` + job.ID + `",` + test.fields + `}`
			response, err := router.Call(
				context.Background(),
				nil,
				rpc.MethodScheduledJobUpdate,
				json.RawMessage(payload),
			)
			if err != nil {
				t.Fatal(err)
			}
			updated := response.(domain.Job)
			if !reflect.DeepEqual(updated.Model, test.want) || !reflect.DeepEqual(updated.Command, test.want) {
				t.Fatalf("model/command = %v/%v, want %v", updated.Model, updated.Command, test.want)
			}
		})
	}
}

func TestRegisteredUpdate_RejectsInvalidNullableValues(t *testing.T) {
	router := rpc.NewRouter()
	var service *domain.Service
	service.Register(router)
	for _, field := range []string{`"model":true`, `"command":[]`} {
		payload := `{"jobId":"job-1",` + field + `}`
		_, err := router.Call(context.Background(), nil, rpc.MethodScheduledJobUpdate, json.RawMessage(payload))
		if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Fatalf("%s invalid nullable value: %v", field, err)
		}
	}
}

func TestCreate_ValidatesAndSchedulesTheFirstRun(t *testing.T) {
	h := newHarness(t)
	job := h.create(
		t,
		rpc.ScheduledJobCreateParams{Name: " Nightly ", Prompt: "check", CronExpression: "0 9 * * *", NodeID: "node-1"},
	)
	if job.Name != "Nightly" || job.AgentKind != domain.DefaultAgentKind || job.Timezone != "UTC" ||
		job.Status != domain.StatusActive {
		t.Fatalf("unexpected defaults: %#v", job)
	}
	if job.NextRunAt != "2026-11-28T09:00:00.000Z" && job.NextRunAt != "2026-11-29T09:00:00.000Z" {
		t.Fatalf("unexpected next run %q", job.NextRunAt)
	}
	if h.refreshes != 1 {
		t.Fatalf("expected the scheduler to be refreshed, got %d", h.refreshes)
	}
	for _, req := range []rpc.ScheduledJobCreateParams{
		{ProjectID: "project-1", Name: "x", Prompt: "p", CronExpression: "bad"},
		{
			ProjectID:      "project-1",
			Name:           "x",
			Prompt:         "p",
			CronExpression: "* * * * *",
			Timezone:       "Mars/Base",
		},
		{
			ProjectID:      "project-1",
			Name:           "x",
			Prompt:         "p",
			CronExpression: "* * * * *",
			AgentKind:      "unknown",
		},
		{
			ProjectID:      "project-1",
			Name:           "x",
			Prompt:         "p",
			CronExpression: "* * * * *",
			NodeID:         "other-node",
		},
		{ProjectID: "missing", Name: "x", Prompt: "p", CronExpression: "* * * * *"},
	} {
		if _, err := h.svc.Create(context.Background(), req); err == nil {
			t.Fatalf("expected %#v to be rejected", req)
		}
	}
}

func TestPauseResumeUpdateAndDelete(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	ref := rpc.ScheduledJobRefParams{JobID: job.ID}
	paused, err := h.svc.Pause(context.Background(), ref)
	if err != nil || paused.Status != domain.StatusPaused {
		t.Fatalf("pause: %#v %v", paused, err)
	}
	every := "*/5 * * * *"
	model := "gpt"
	updated, err := h.svc.Update(
		context.Background(),
		rpc.ScheduledJobUpdateParams{JobID: job.ID,
			CronExpression: &every, Model: rpc.OptionalNullable{Set: true, Value: &model}},
	)
	if err != nil || updated.NextRunAt != "2026-11-28T10:05:00.000Z" ||
		*updated.Model != "gpt" {
		t.Fatalf("update must reschedule a changed cron: %#v %v", updated, err)
	}
	cleared, _ := h.svc.Update(
		context.Background(),
		rpc.ScheduledJobUpdateParams{JobID: job.ID, Model: rpc.OptionalNullable{Set: true}},
	)
	if cleared.Model != nil {
		t.Fatalf("explicit null must clear the model: %#v", cleared)
	}
	resumed, _ := h.svc.Resume(context.Background(), ref)
	if resumed.Status != domain.StatusActive {
		t.Fatalf("resume: %#v", resumed)
	}
	if _, err := h.svc.Delete(context.Background(), ref); err != nil {
		t.Fatalf("delete: %v", err)
	}
	listed, _ := h.svc.List(context.Background(), rpc.ScheduledJobListParams{})
	if len(listed) != 0 {
		t.Fatalf("deleted job must be gone: %#v", listed)
	}
	if got := strings.Join(h.changes, " "); got != "created updated updated updated updated deleted" {
		t.Fatalf("changes = %s", got)
	}
}

func TestClaimOccurrence_ClaimsOnceWithinTheWindow(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "* * * * *"})
	due, _ := domain.ParseTime(job.NextRunAt)
	if _, err := h.svc.ClaimOccurrence(context.Background(), job.ID, due); !errors.Is(err, domain.ErrClaimRejected) {
		t.Fatalf("an occurrence must not be claimed before it is due, got %v", err)
	}
	h.clock.now = due.Add(10 * time.Second)
	claim, err := h.svc.ClaimOccurrence(context.Background(), job.ID, due)
	if err != nil {
		t.Fatalf("claim: %v", err)
	}
	if !claim.NextRunAt.Equal(due.Add(time.Minute)) || claim.ProjectPath == "" || claim.Prompt != "p" {
		t.Fatalf("unexpected claim: %#v", claim)
	}
	if _, err := h.svc.ClaimOccurrence(context.Background(), job.ID, due); !errors.Is(err, domain.ErrClaimRejected) {
		t.Fatalf("an occurrence must be claimed only once, got %v", err)
	}
	late := claim.NextRunAt
	h.clock.now = late.Add(2 * time.Minute)
	if _, err := h.svc.ClaimOccurrence(context.Background(), job.ID, late); !errors.Is(err, domain.ErrClaimRejected) {
		t.Fatalf("an occurrence past the window must be skipped, got %v", err)
	}
}

func TestSnapshot_FastForwardsOverdueJobsUnlessProtected(t *testing.T) {
	h := newHarness(t)
	overdue := h.create(t, rpc.ScheduledJobCreateParams{Name: "A", Prompt: "p", CronExpression: "0 * * * *"})
	protected := h.create(t, rpc.ScheduledJobCreateParams{Name: "B", Prompt: "p", CronExpression: "0 * * * *"})
	h.clock.now = h.clock.now.Add(3 * time.Hour)
	protectedDue, _ := domain.ParseTime(protected.NextRunAt)
	occurrences, err := h.svc.Snapshot(
		context.Background(),
		[]domain.Occurrence{{JobID: protected.ID, NextRunAt: protectedDue}},
	)
	if err != nil {
		t.Fatalf("snapshot: %v", err)
	}
	byID := map[string]time.Time{}
	for _, occurrence := range occurrences {
		byID[occurrence.JobID] = occurrence.NextRunAt
	}
	if !byID[overdue.ID].After(h.clock.now) {
		t.Fatalf("overdue job must move to a future occurrence, got %v", byID[overdue.ID])
	}
	if !byID[protected.ID].Equal(protectedDue) {
		t.Fatalf("protected job must keep its occurrence, got %v", byID[protected.ID])
	}
}

func TestRunNowExecutesAndRecordsTheResult(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "fail", CronExpression: "0 9 * * *"})
	if _, err := h.svc.Pause(
		context.Background(),
		rpc.ScheduledJobRefParams{JobID: job.ID},
	); err != nil {
		t.Fatalf("pause: %v", err)
	}
	result, err := h.svc.RunNow(
		context.Background(),
		rpc.ScheduledJobRefParams{JobID: job.ID},
	)
	if err != nil {
		t.Fatalf("run now: %v", err)
	}
	if !result.OK || result.Run.JobID != job.ID || result.Run.Trigger != domain.TriggerManual {
		t.Fatalf("manual run result = %#v", result)
	}
	if len(h.launched) != 1 {
		t.Fatalf("expected one launched run, got %d", len(h.launched))
	}
	h.changes = nil
	h.svc.Execute(context.Background(), h.launched[0])
	h.svc.Execute(context.Background(), h.launched[0])
	if got := strings.Join(h.changes, " "); got != "run run" { // started and finished, once
		t.Fatalf("changes = %s", got)
	}
	if len(h.agentRuns) != 1 || !strings.HasPrefix(h.agentRuns[0], "ys:fail@") {
		t.Fatalf("expected exactly one agent run, got %v", h.agentRuns)
	}
	runs, _ := h.svc.ListRuns(
		context.Background(),
		rpc.ScheduledJobListRunsParams{JobID: job.ID},
	)
	run := runs[0]
	if run.Status != domain.RunFailed || *run.ErrorCode != "AGENT_EXECUTION_FAILED" || *run.ResponseBody != "partial" ||
		run.Trigger != domain.TriggerManual {
		t.Fatalf("unexpected run: %#v", run)
	}
	stored, _ := scheduledjobstore.NewJobs(h.database).GetJob(context.Background(), job.ID)
	if stored.LastRunStatus == nil || *stored.LastRunStatus != domain.RunFailed {
		t.Fatalf("job last-run summary not recorded: %#v", stored)
	}
}

func TestExecute_FailsWhenTheProjectHasNoCheckoutHere(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	run := domain.NewPendingRun(job, "run-1", job.NextRunAt, domain.TriggerManual, h.clock.now)
	if err := scheduledjobstore.NewJobs(h.database).CreateRun(context.Background(), run); err != nil {
		t.Fatalf("seed run: %v", err)
	}
	h.svc.Execute(context.Background(), domain.Claim{JobID: job.ID, RunID: "run-1", Prompt: "p", AgentKind: "pi"})
	runs, _ := scheduledjobstore.NewJobs(h.database).ListRuns(context.Background(), job.ID, 5)
	if runs[0].Status != domain.RunFailed || *runs[0].ErrorCode != "PROJECT_PATH_MISSING" || len(h.agentRuns) != 0 {
		t.Fatalf("expected a path failure without running the agent: %#v", runs[0])
	}
}

func TestRecover_FailsUnfinishedRuns(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	store := scheduledjobstore.NewJobs(h.database)
	for _, runID := range []string{"pending", "running"} {
		if err := store.CreateRun(
			context.Background(),
			domain.NewPendingRun(job, runID, domain.FormatTime(h.clock.now)+runID, domain.TriggerManual, h.clock.now),
		); err != nil {
			t.Fatalf("seed: %v", err)
		}
	}
	if _, err := store.MarkRunStarted(context.Background(), "running", h.clock.now); err != nil {
		t.Fatalf("start: %v", err)
	}
	if err := h.svc.Recover(context.Background()); err != nil {
		t.Fatalf("recover: %v", err)
	}
	runs, _ := store.ListRuns(context.Background(), job.ID, 5)
	for _, run := range runs {
		if run.Status != domain.RunFailed || *run.ErrorCode != "DAEMON_INTERRUPTED" {
			t.Fatalf("expected interrupted run, got %#v", run)
		}
	}
}
