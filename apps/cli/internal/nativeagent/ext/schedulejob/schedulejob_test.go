package schedulejob

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/toolschema"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/scheduledjob"
)

// fakeBackend records the calls the tools make, in order.
type fakeBackend struct {
	calls   []string
	created rpc.ScheduledJobCreateParams
	updated rpc.ScheduledJobUpdateParams
	listed  any
}

func (f *fakeBackend) List(_ context.Context, req rpc.ScheduledJobListParams) ([]scheduledjob.Job, error) {
	f.calls, f.listed = append(f.calls, "list"), req
	return []scheduledjob.Job{{ID: "j1", ProjectID: req.ProjectID}}, nil
}

func (f *fakeBackend) Get(_ context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error) {
	return scheduledjob.Job{ID: req.JobID, Name: "Digest"}, nil
}

func (f *fakeBackend) Create(_ context.Context, req rpc.ScheduledJobCreateParams) (scheduledjob.Job, error) {
	f.calls, f.created = append(f.calls, "create"), req
	return scheduledjob.Job{ID: "j-new", Status: scheduledjob.StatusActive, NextRunAt: "2026-12-07T09:00:00.000Z"}, nil
}

func (f *fakeBackend) Update(_ context.Context, req rpc.ScheduledJobUpdateParams) (scheduledjob.Job, error) {
	f.calls, f.updated = append(f.calls, "update"), req
	return scheduledjob.Job{ID: req.JobID, Status: scheduledjob.StatusActive}, nil
}

func (f *fakeBackend) Pause(_ context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error) {
	f.calls = append(f.calls, "pause "+req.JobID)
	return scheduledjob.Job{ID: req.JobID, Status: scheduledjob.StatusPaused}, nil
}

func (f *fakeBackend) Resume(_ context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error) {
	f.calls = append(f.calls, "resume "+req.JobID)
	return scheduledjob.Job{ID: req.JobID, Status: scheduledjob.StatusActive}, nil
}

func (f *fakeBackend) Delete(_ context.Context, req rpc.ScheduledJobRefParams) (rpc.OKResult, error) {
	f.calls = append(f.calls, "delete "+req.JobID)
	return rpc.OKResult{OK: true}, nil
}

func (f *fakeBackend) ListRuns(_ context.Context, req rpc.ScheduledJobListRunsParams) ([]scheduledjob.Run, error) {
	f.calls, f.listed = append(f.calls, "runs"), req
	return []scheduledjob.Run{{ID: "r1", JobID: req.JobID, Status: scheduledjob.RunSucceeded}}, nil
}

func (f *fakeBackend) RunNow(_ context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.RunNowResult, error) {
	f.calls = append(f.calls, "run "+req.JobID)
	return scheduledjob.RunNowResult{OK: true, Run: scheduledjob.Run{ID: "r9", JobID: req.JobID}}, nil
}

func sessionTools(backend Backend) tools {
	return tools{backend: backend, projectID: "p1", timezone: func() string { return "Pacific/Auckland" }}
}

func run(t *testing.T, backend Backend, name, input string) (extension.AgentToolResult, error) {
	t.Helper()
	for _, definition := range sessionTools(backend).definitions() {
		if definition.Name == name {
			return definition.Execute(t.Context(), "call-1", json.RawMessage(input), nil)
		}
	}
	t.Fatalf("no tool %s", name)
	return extension.AgentToolResult{}, nil
}

func text(result extension.AgentToolResult) string { return result.Content[0].(ai.TextContent).Text }

func TestToolsHaveValidSchemas(t *testing.T) {
	var names []string
	for _, definition := range (tools{}).definitions() {
		names = append(names, definition.Name)
	}
	if err := toolschema.Check(schemas, names); err != nil {
		t.Fatal(err)
	}
}

func TestListDefaultsToTheSessionsProject(t *testing.T) {
	backend := &fakeBackend{}
	listed, err := run(t, backend, "scheduled_job_list", `{}`)
	if err != nil || backend.listed != (rpc.ScheduledJobListParams{ProjectID: "p1"}) ||
		!strings.Contains(text(listed), `"j1"`) {
		t.Fatalf("list = %q, %+v, %v", text(listed), backend.listed, err)
	}
	if _, err := run(t, backend, "scheduled_job_list", `{"projectId": "p2"}`); err != nil ||
		backend.listed != (rpc.ScheduledJobListParams{ProjectID: "p2"}) {
		t.Fatalf("list p2 = %+v, %v", backend.listed, err)
	}
}

func TestToolsWithoutAProjectAskForOne(t *testing.T) {
	noProject := tools{backend: &fakeBackend{}, timezone: LocalTimezone}
	for _, definition := range noProject.definitions() {
		if definition.Name != "scheduled_job_list" {
			continue
		}
		if _, err := definition.Execute(t.Context(), "c", json.RawMessage(`{}`), nil); err == nil ||
			!strings.Contains(err.Error(), "projectId") {
			t.Fatalf("err = %v", err)
		}
	}
}

func TestCreateUsesTheSessionsProjectAndTheLocalTimezone(t *testing.T) {
	backend := &fakeBackend{}
	result, err := run(t, backend, "scheduled_job_create",
		`{"name": "Digest", "prompt": "Summarize yesterday's commits", "cronExpression": "0 9 * * MON-FRI"}`)
	if err != nil {
		t.Fatal(err)
	}
	if backend.created != (rpc.ScheduledJobCreateParams{
		ProjectID: "p1", Name: "Digest", Prompt: "Summarize yesterday's commits",
		CronExpression: "0 9 * * MON-FRI", Timezone: "Pacific/Auckland",
	}) {
		t.Fatalf("created = %+v", backend.created)
	}
	details, _ := result.Details.(map[string]any)
	if details["jobId"] != "j-new" || details["nextRunAt"] != "2026-12-07T09:00:00.000Z" {
		t.Fatalf("details = %+v", details)
	}
}

func TestUpdateChangesFieldsThenStatus(t *testing.T) {
	backend := &fakeBackend{}
	result, err := run(t, backend, "scheduled_job_update", `{"jobId": "j1", "prompt": "New", "status": "paused"}`)
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(backend.calls, ", "); got != "update, pause j1" {
		t.Fatalf("calls = %s", got)
	}
	if *backend.updated.Prompt != "New" || backend.updated.Name != nil || backend.updated.Model.Set {
		t.Fatalf("updated = %+v", backend.updated)
	}
	if details, _ := result.Details.(map[string]any); details["status"] != scheduledjob.StatusPaused {
		t.Fatalf("details = %+v", details)
	}
}

func TestUpdateWithOnlyAStatusLeavesTheDefinition(t *testing.T) {
	backend := &fakeBackend{}
	if _, err := run(t, backend, "scheduled_job_update", `{"jobId": "j1", "status": "active"}`); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(backend.calls, ", "); got != "resume j1" {
		t.Fatalf("calls = %s", got)
	}
}

func TestUpdateRefusesNothingAndAnUnknownStatus(t *testing.T) {
	for _, input := range []string{`{"jobId": "j1"}`, `{"jobId": "j1", "status": "disabled"}`, `{"prompt": "x"}`} {
		backend := &fakeBackend{}
		if _, err := run(t, backend, "scheduled_job_update", input); err == nil || len(backend.calls) != 0 {
			t.Fatalf("%s: calls = %v, err = %v", input, backend.calls, err)
		}
	}
}

func TestDeleteRunAndRuns(t *testing.T) {
	backend := &fakeBackend{}
	if _, err := run(t, backend, "scheduled_job_delete", `{}`); err == nil {
		t.Fatal("deleted without a job id")
	}
	if _, err := run(t, backend, "scheduled_job_delete", `{"jobId": "j1"}`); err != nil {
		t.Fatal(err)
	}
	started, err := run(t, backend, "scheduled_job_run", `{"jobId": "j1"}`)
	if details, _ := started.Details.(map[string]any); err != nil || !strings.Contains(text(started), "r9") ||
		details["jobName"] != "Digest" {
		t.Fatalf("run = %q, %+v, %v", text(started), started.Details, err)
	}
	runs, err := run(t, backend, "scheduled_job_runs", `{"jobId": "j1"}`)
	if err != nil || !strings.Contains(text(runs), `"r1"`) ||
		backend.listed != (rpc.ScheduledJobListRunsParams{JobID: "j1", Limit: defaultRunLimit}) {
		t.Fatalf("runs = %q, %+v, %v", text(runs), backend.listed, err)
	}
	if details, _ := runs.Details.(map[string]any); details["latestStatus"] != scheduledjob.RunSucceeded {
		t.Fatalf("runs details = %+v", runs.Details)
	}
	if got := strings.Join(backend.calls, ", "); got != "delete j1, run j1, runs" {
		t.Fatalf("calls = %s", got)
	}
}

func TestLocalTimezoneIsAnIANAName(t *testing.T) {
	t.Setenv("TZ", "Europe/Berlin")
	if zone := LocalTimezone(); zone != "Europe/Berlin" {
		t.Fatalf("zone = %s", zone)
	}
	t.Setenv("TZ", "Not/AZone")
	if zone := LocalTimezone(); !validZone(zone) {
		t.Fatalf("zone = %s", zone)
	}
}
