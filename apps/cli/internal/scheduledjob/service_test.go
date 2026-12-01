package scheduledjob_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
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
	jobstore "yishan/apps/cli/internal/scheduledjob/store"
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
	if err := projectstore.NewProjectStore(database).Create(context.Background(),
		project.Project{
			ID:             "project-1",
			OrganizationID: "org-1",
			Name:           "Project",
			SourceType:     "unknown",
			TaskPrefix:     &prefix,
		},
		&project.PrimaryWorkspaceInput{ID: "primary-1", NodeID: "node-1", LocalPath: projectPath}); err != nil {
		t.Fatalf("seed project: %v", err)
	}
	projects := projectstore.NewProjectStore(database)
	workspaces := workspacestore.NewWorkspaceStore(database)
	harness.svc = domain.NewService(domain.Deps{
		Store: jobstore.NewScheduledJobStore(database), NodeID: "node-1", Now: harness.clock.Now,
		ProjectOrganization: func(ctx context.Context, projectID string) (string, bool, error) {
			record, err := projects.Get(ctx, projectID)
			if errors.Is(err, project.ErrProjectNotFound) {
				return "", false, nil
			}
			return record.OrganizationID, err == nil, err
		},
		ProjectPath: func(ctx context.Context, projectID string) string {
			primary, found, err := workspaces.PrimaryWorkspace(ctx, projectID, "node-1")
			if err != nil || !found {
				return ""
			}
			return primary.LocalPath
		},
		RunAgent: func(_ context.Context, agentKind, prompt, _ string, path string) (string, error) {
			harness.mu.Lock()
			defer harness.mu.Unlock()
			harness.agentRuns = append(harness.agentRuns, agentKind+":"+prompt+"@"+path)
			if prompt == "fail" {
				return "partial", errors.New("exit status 1")
			}
			return "done", nil
		},
		ScheduleChanged: func() { harness.refreshes++ },
		LaunchRun:       func(claim domain.Claim) { harness.launched = append(harness.launched, claim) },
	})
	return harness
}

func (h *testHarness) create(t *testing.T, req rpc.ScheduledJobCreateParams) domain.Job {
	t.Helper()
	if req.OrganizationID == "" {
		req.OrganizationID, req.ProjectID = "org-1", "project-1"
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
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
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
			payload := `{"organizationId":"org-1","jobId":"` + job.ID + `",` + test.fields + `}`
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
		payload := `{"organizationId":"org-1","jobId":"job-1",` + field + `}`
		_, err := router.Call(context.Background(), nil, rpc.MethodScheduledJobUpdate, json.RawMessage(payload))
		if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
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
		{OrganizationID: "org-1", ProjectID: "project-1", Name: "x", Prompt: "p", CronExpression: "bad"},
		{
			OrganizationID: "org-1",
			ProjectID:      "project-1",
			Name:           "x",
			Prompt:         "p",
			CronExpression: "* * * * *",
			Timezone:       "Mars/Base",
		},
		{
			OrganizationID: "org-1",
			ProjectID:      "project-1",
			Name:           "x",
			Prompt:         "p",
			CronExpression: "* * * * *",
			AgentKind:      "unknown",
		},
		{
			OrganizationID: "org-1",
			ProjectID:      "project-1",
			Name:           "x",
			Prompt:         "p",
			CronExpression: "* * * * *",
			NodeID:         "other-node",
		},
		{OrganizationID: "org-1", ProjectID: "missing", Name: "x", Prompt: "p", CronExpression: "* * * * *"},
		{OrganizationID: "org-2", ProjectID: "project-1", Name: "x", Prompt: "p", CronExpression: "* * * * *"},
	} {
		if _, err := h.svc.Create(context.Background(), req); err == nil {
			t.Fatalf("expected %#v to be rejected", req)
		}
	}
}

func TestPauseResumeUpdateAndDelete(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	ref := rpc.ScheduledJobRefParams{OrganizationID: "org-1", JobID: job.ID}
	paused, err := h.svc.Pause(context.Background(), ref)
	if err != nil || paused.Status != domain.StatusPaused {
		t.Fatalf("pause: %#v %v", paused, err)
	}
	every := "*/5 * * * *"
	model := "gpt"
	updated, err := h.svc.Update(
		context.Background(),
		rpc.ScheduledJobUpdateParams{OrganizationID: "org-1", JobID: job.ID,
			CronExpression: &every, Model: rpc.OptionalNullable{Set: true, Value: &model}},
	)
	if err != nil || updated.NextRunAt != "2026-11-28T10:05:00.000Z" ||
		*updated.Model != "gpt" {
		t.Fatalf("update must reschedule a changed cron: %#v %v", updated, err)
	}
	cleared, _ := h.svc.Update(
		context.Background(),
		rpc.ScheduledJobUpdateParams{OrganizationID: "org-1", JobID: job.ID, Model: rpc.OptionalNullable{Set: true}},
	)
	if cleared.Model != nil {
		t.Fatalf("explicit null must clear the model: %#v", cleared)
	}
	resumed, _ := h.svc.Resume(context.Background(), ref)
	if resumed.Status != domain.StatusActive {
		t.Fatalf("resume: %#v", resumed)
	}
	if _, err := h.svc.Pause(
		context.Background(),
		rpc.ScheduledJobRefParams{OrganizationID: "org-2", JobID: job.ID},
	); err == nil {
		t.Fatal("a job from another organization must not be found")
	}
	if _, err := h.svc.Delete(context.Background(), ref); err != nil {
		t.Fatalf("delete: %v", err)
	}
	listed, _ := h.svc.List(context.Background(), rpc.ScheduledJobListParams{OrganizationID: "org-1"})
	if len(listed) != 0 {
		t.Fatalf("deleted job must be gone: %#v", listed)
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
		[]domain.ScheduledOccurrence{{JobID: protected.ID, NextRunAt: protectedDue}},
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
		rpc.ScheduledJobRefParams{OrganizationID: "org-1", JobID: job.ID},
	); err != nil {
		t.Fatalf("pause: %v", err)
	}
	result, err := h.svc.RunNow(
		context.Background(),
		rpc.ScheduledJobRefParams{OrganizationID: "org-1", JobID: job.ID},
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
	h.svc.Execute(context.Background(), h.launched[0])
	h.svc.Execute(context.Background(), h.launched[0])
	if len(h.agentRuns) != 1 || !strings.HasPrefix(h.agentRuns[0], "pi:fail@") {
		t.Fatalf("expected exactly one agent run, got %v", h.agentRuns)
	}
	runs, _ := h.svc.ListRuns(
		context.Background(),
		rpc.ScheduledJobListRunsParams{OrganizationID: "org-1", JobID: job.ID},
	)
	run := runs[0]
	if run.Status != domain.RunFailed || *run.ErrorCode != "AGENT_EXECUTION_FAILED" || *run.ResponseBody != "partial" ||
		run.Trigger != domain.TriggerManual {
		t.Fatalf("unexpected run: %#v", run)
	}
	stored, _ := jobstore.NewScheduledJobStore(h.database).GetJob(context.Background(), job.ID)
	if stored.LastRunStatus == nil || *stored.LastRunStatus != domain.RunFailed {
		t.Fatalf("job last-run summary not recorded: %#v", stored)
	}
}

func TestExecute_FailsWhenTheProjectHasNoCheckoutHere(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	run := domain.NewPendingRun(job, "run-1", job.NextRunAt, domain.TriggerManual, h.clock.now)
	if err := jobstore.NewScheduledJobStore(h.database).CreateRun(context.Background(), run); err != nil {
		t.Fatalf("seed run: %v", err)
	}
	h.svc.Execute(context.Background(), domain.Claim{JobID: job.ID, RunID: "run-1", Prompt: "p", AgentKind: "pi"})
	runs, _ := jobstore.NewScheduledJobStore(h.database).ListRuns(context.Background(), job.ID, 5)
	if runs[0].Status != domain.RunFailed || *runs[0].ErrorCode != "PROJECT_PATH_MISSING" || len(h.agentRuns) != 0 {
		t.Fatalf("expected a path failure without running the agent: %#v", runs[0])
	}
}

func TestRecover_FailsUnfinishedRuns(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	store := jobstore.NewScheduledJobStore(h.database)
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
