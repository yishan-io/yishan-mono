package scheduledjob_test

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"yishan/apps/cli/internal/rpc"
	domain "yishan/apps/cli/internal/scheduledjob"
)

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

func TestRunNow_RunsAPausedJobAndRecordsTheResult(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "fail", CronExpression: "0 9 * * *"})
	if _, err := h.svc.Pause(context.Background(), rpc.ScheduledJobRefParams{JobID: job.ID}); err != nil {
		t.Fatalf("pause: %v", err)
	}
	h.changes = nil
	run := runOnce(t, h, job)
	h.hub.Close()                                                  // waits for the run's last change
	if got := strings.Join(h.changes, " "); got != "run run run" { // created, started, finished
		t.Fatalf("changes = %s", got)
	}
	if len(h.agentRuns) != 1 || !strings.HasPrefix(h.agentRuns[0], "ys:fail@") {
		t.Fatalf("expected exactly one agent run, got %v", h.agentRuns)
	}
	if run.Status != domain.RunFailed || *run.ErrorCode != "AGENT_EXECUTION_FAILED" || *run.ResponseBody != "partial" ||
		run.Trigger != domain.TriggerManual || run.ScheduledFor != "2026-11-28T10:00:30.000Z" {
		t.Fatalf("unexpected run: %#v", run)
	}
	stored, _ := h.svc.Get(context.Background(), rpc.ScheduledJobRefParams{JobID: job.ID})
	if stored.LastRunStatus == nil || *stored.LastRunStatus != domain.RunFailed || stored.LastRunAt == nil ||
		*stored.LastErrorCode != "AGENT_EXECUTION_FAILED" || stored.LastScheduledFor != nil {
		t.Fatalf("job last-run summary not derived: %#v", stored)
	}
}

func TestRunNow_FailsWhenTheProjectHasNoCheckoutHere(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	if _, err := h.database.Exec(`DELETE FROM workspaces WHERE id = 'primary-1'`); err != nil {
		t.Fatalf("remove checkout: %v", err)
	}
	run := runOnce(t, h, job)
	if run.Status != domain.RunFailed || *run.ErrorCode != "PROJECT_PATH_MISSING" || len(h.agentRuns) != 0 {
		t.Fatalf("expected a path failure without running the agent: %#v", run)
	}
}

func TestRunNow_FailsWithoutTheHub(t *testing.T) {
	h := newHarness(t)
	job := h.create(t, rpc.ScheduledJobCreateParams{Name: "Job", Prompt: "p", CronExpression: "0 9 * * *"})
	svc := domain.NewService(domain.Deps{Store: h.store, NodeID: "node-1"})
	if _, err := svc.RunNow(context.Background(), rpc.ScheduledJobRefParams{JobID: job.ID}); err == nil {
		t.Fatal("expected RunNow to fail without the hub")
	}
}

func TestGet_RejectsARuleThatIsNotAScheduledJob(t *testing.T) {
	h := newHarness(t)
	if _, err := h.database.Exec(`INSERT INTO hub_rules (id, project_id, node_id, name, trigger_source,
		trigger_type, action_kind, created_at, updated_at)
		VALUES ('other', 'project-1', 'node-1', 'PR', 'github', 'pull_request.checks_failed', 'agent_run', '', '')`,
	); err != nil {
		t.Fatalf("seed rule: %v", err)
	}
	_, err := h.svc.Get(context.Background(), rpc.ScheduledJobRefParams{JobID: "other"})
	if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeNotFound {
		t.Fatalf("Get(other) error = %v, want not found", err)
	}
	if jobs, _ := h.svc.List(context.Background(), rpc.ScheduledJobListParams{}); len(jobs) != 0 {
		t.Fatalf("List = %#v, want no jobs", jobs)
	}
}
