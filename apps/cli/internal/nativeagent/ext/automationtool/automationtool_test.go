package automationtool

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/nativeagent/toolschema"
	"yishan/apps/cli/internal/rpc"
)

// fakeBackend records the calls the tools make, in order.
type fakeBackend struct {
	calls   []string
	created rpc.AutomationCreateParams
	updated rpc.AutomationUpdateParams
	listed  any
}

func (f *fakeBackend) List(_ context.Context, req rpc.AutomationListParams) ([]automation.Automation, error) {
	f.calls, f.listed = append(f.calls, "list"), req
	return []automation.Automation{{ID: "a1", ProjectID: req.ProjectID}}, nil
}

func (f *fakeBackend) Get(_ context.Context, req rpc.AutomationRefParams) (automation.Automation, error) {
	return automation.Automation{ID: req.AutomationID, Name: "Digest"}, nil
}

func (f *fakeBackend) Create(_ context.Context, req rpc.AutomationCreateParams) (automation.Automation, error) {
	f.calls, f.created = append(f.calls, "create"), req
	next := "2026-12-07T09:00:00.000Z"
	schedule := &automation.Schedule{CronExpression: "0 9 * * *"}
	return automation.Automation{
		ID: "a-new", Status: automation.StatusActive, NextFireAt: &next,
		Trigger: automation.Trigger{Source: "schedule", Schedule: schedule},
	}, nil
}

func (f *fakeBackend) Update(_ context.Context, req rpc.AutomationUpdateParams) (automation.Automation, error) {
	f.calls, f.updated = append(f.calls, "update"), req
	return automation.Automation{ID: req.AutomationID, Status: automation.StatusActive}, nil
}

func (f *fakeBackend) SetStatus(
	_ context.Context,
	req rpc.AutomationSetStatusParams,
) (automation.Automation, error) {
	f.calls = append(f.calls, req.Status+" "+req.AutomationID)
	return automation.Automation{ID: req.AutomationID, Status: req.Status}, nil
}

func (f *fakeBackend) Delete(_ context.Context, req rpc.AutomationRefParams) (rpc.OKResult, error) {
	f.calls = append(f.calls, "delete "+req.AutomationID)
	return rpc.OKResult{OK: true}, nil
}

func (f *fakeBackend) ListRuns(_ context.Context, req rpc.AutomationListRunsParams) ([]automation.Run, error) {
	f.calls, f.listed = append(f.calls, "runs"), req
	return []automation.Run{{ID: "r1", AutomationID: req.AutomationID, Status: automation.RunSucceeded}}, nil
}

func (f *fakeBackend) RunNow(_ context.Context, req rpc.AutomationRefParams) (automation.RunNowResult, error) {
	f.calls = append(f.calls, "run "+req.AutomationID)
	return automation.RunNowResult{OK: true, Run: automation.Run{ID: "r9", AutomationID: req.AutomationID}}, nil
}

func (f *fakeBackend) Test(_ context.Context, req rpc.AutomationTestParams) (automation.RunNowResult, error) {
	f.calls = append(f.calls, "test "+req.AutomationID+" "+req.EventID)
	return automation.RunNowResult{OK: true, Run: automation.Run{ID: "r10", AutomationID: req.AutomationID}}, nil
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
	listed, err := run(t, backend, "automation_list", `{}`)
	if err != nil || backend.listed != (rpc.AutomationListParams{ProjectID: "p1"}) ||
		!strings.Contains(text(listed), `"a1"`) {
		t.Fatalf("list = %q, %+v, %v", text(listed), backend.listed, err)
	}
	if _, err := run(t, backend, "automation_list", `{"projectId": "p2"}`); err != nil ||
		backend.listed != (rpc.AutomationListParams{ProjectID: "p2"}) {
		t.Fatalf("list p2 = %+v, %v", backend.listed, err)
	}
}

func TestToolsWithoutAProjectAskForOne(t *testing.T) {
	noProject := tools{backend: &fakeBackend{}, timezone: automation.LocalTimezone}
	for _, definition := range noProject.definitions() {
		if definition.Name != "automation_list" {
			continue
		}
		if _, err := definition.Execute(t.Context(), "c", json.RawMessage(`{}`), nil); err == nil ||
			!strings.Contains(err.Error(), "projectId") {
			t.Fatalf("err = %v", err)
		}
	}
}

func TestCreateUsesTheSessionsProjectTheLocalTimezoneAndTheYishanAgent(t *testing.T) {
	backend := &fakeBackend{}
	result, err := run(t, backend, "automation_create", `{"name": "Digest",
		"trigger": {"schedule": {"cronExpression": "0 9 * * MON-FRI"}},
		"action": {"agentRun": {"prompt": "Summarize", "agentKind": "claude", "command": "rm -rf /"}}}`)
	if err != nil {
		t.Fatal(err)
	}
	created := backend.created
	if created.ProjectID != "p1" || created.Name != "Digest" || created.Trigger.Source != "schedule" ||
		created.Trigger.Schedule.Timezone != "Pacific/Auckland" || created.Action.Kind != "agent_run" ||
		created.Action.AgentRun.Prompt != "Summarize" || created.Action.AgentRun.AgentKind != "" ||
		created.Action.AgentRun.Command != nil {
		t.Fatalf("created = %+v", created)
	}
	details, _ := result.Details.(map[string]any)
	if details["automationId"] != "a-new" || details["nextFireAt"] != "2026-12-07T09:00:00.000Z" ||
		details["cronExpression"] != "0 9 * * *" {
		t.Fatalf("details = %+v", details)
	}
	if _, err := run(t, &fakeBackend{}, "automation_create", `{"name": "x"}`); err == nil {
		t.Fatal("created without a trigger and an action")
	}
}

func TestCreateDelegatesAGitHubEvent(t *testing.T) {
	backend := &fakeBackend{}
	if _, err := run(t, backend, "automation_create", `{"name": "Triage",
		"trigger": {"source": "github", "type": "github.issue.opened", "filters": {"labels": ["bug"]}},
		"action": {"delegate": {"prompt": "Look at {{event.url}}", "agentKind": "claude"}}}`); err != nil {
		t.Fatal(err)
	}
	trigger, action := backend.created.Trigger, backend.created.Action
	if trigger.Source != "github" || trigger.Type != "github.issue.opened" || trigger.Filters.Labels[0] != "bug" ||
		action.Kind != "delegate" || action.Delegate.AgentKind != "claude" {
		t.Fatalf("created = %+v %+v", trigger, action)
	}
	for _, input := range []string{
		`{"name": "x", "trigger": {"type": "github.pr.opened"}, "action": {"delegate": {"prompt": "y"}}}`,
		`{"name": "x", "trigger": {"source": "github"}, "action": {}}`,
	} {
		if _, err := run(t, &fakeBackend{}, "automation_create", input); err == nil {
			t.Fatalf("created %s", input)
		}
	}
}

func TestCreateOffersEveryGitHubEvent(t *testing.T) {
	var schema struct {
		Properties struct {
			Trigger struct {
				Properties struct {
					Type struct {
						Enum []string `json:"enum"`
					} `json:"type"`
				} `json:"properties"`
			} `json:"trigger"`
		} `json:"properties"`
	}
	if err := json.Unmarshal(toolschema.Load(schemas, "automation_create"), &schema); err != nil {
		t.Fatal(err)
	}
	known, err := (&automation.Service{}).TriggerTypes(t.Context(), rpc.AutomationTriggerTypesParams{})
	if err != nil {
		t.Fatal(err)
	}
	var want []string
	for _, trigger := range known {
		if trigger.Source == automation.TriggerGitHub {
			want = append(want, trigger.Type)
		}
	}
	if got := schema.Properties.Trigger.Properties.Type.Enum; !slices.Equal(got, want) {
		t.Fatalf("types = %v, want %v", got, want)
	}
}

func TestUpdateSendsFiltersAndDelegateSettings(t *testing.T) {
	backend := &fakeBackend{}
	if _, err := run(t, backend, "automation_update", `{"automationId": "a1",
		"trigger": {"filters": {"labels": []}}, "action": {"delegate": {"prompt": "New"}}}`); err != nil {
		t.Fatal(err)
	}
	if backend.updated.Trigger.Filters == nil || backend.updated.Action.Delegate.Prompt != "New" {
		t.Fatalf("updated = %+v", backend.updated)
	}
}

func TestUpdateChangesFieldsThenStatus(t *testing.T) {
	backend := &fakeBackend{}
	result, err := run(t, backend, "automation_update", `{"automationId": "a1",
		"action": {"agentRun": {"prompt": "New", "command": "make"}}, "status": "paused"}`)
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(backend.calls, ", "); got != "update, paused a1" {
		t.Fatalf("calls = %s", got)
	}
	agent := backend.updated.Action.AgentRun
	if *agent.Prompt != "New" || backend.updated.Name != nil || agent.Model.Set || agent.Command.Set {
		t.Fatalf("updated = %+v", backend.updated)
	}
	if details, _ := result.Details.(map[string]any); details["status"] != automation.StatusPaused {
		t.Fatalf("details = %+v", details)
	}
}

func TestUpdateWithOnlyAStatusLeavesTheDefinition(t *testing.T) {
	backend := &fakeBackend{}
	if _, err := run(t, backend, "automation_update", `{"automationId": "a1", "status": "active"}`); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(backend.calls, ", "); got != "active a1" {
		t.Fatalf("calls = %s", got)
	}
}

func TestUpdateRefusesNothingAndAnUnknownStatus(t *testing.T) {
	for _, input := range []string{
		`{"automationId": "a1"}`, `{"automationId": "a1", "status": "disabled"}`, `{"name": "x"}`,
		`{"automationId": "a1", "action": {"agentRun": {"command": "make"}}}`,
	} {
		backend := &fakeBackend{}
		if _, err := run(t, backend, "automation_update", input); err == nil || len(backend.calls) != 0 {
			t.Fatalf("%s: calls = %v, err = %v", input, backend.calls, err)
		}
	}
}

func TestDeleteRunTestAndRuns(t *testing.T) {
	backend := &fakeBackend{}
	if _, err := run(t, backend, "automation_delete", `{}`); err == nil {
		t.Fatal("deleted without an automation id")
	}
	if _, err := run(t, backend, "automation_delete", `{"automationId": "a1"}`); err != nil {
		t.Fatal(err)
	}
	started, err := run(t, backend, "automation_run", `{"automationId": "a1"}`)
	if details, _ := started.Details.(map[string]any); err != nil || !strings.Contains(text(started), "r9") ||
		details["automationName"] != "Digest" {
		t.Fatalf("run = %q, %+v, %v", text(started), started.Details, err)
	}
	if _, err := run(t, backend, "automation_run", `{"automationId": "a1", "eventId": "e1"}`); err != nil {
		t.Fatal(err)
	}
	runs, err := run(t, backend, "automation_runs", `{"automationId": "a1"}`)
	if err != nil || !strings.Contains(text(runs), `"r1"`) ||
		backend.listed != (rpc.AutomationListRunsParams{AutomationID: "a1", Limit: defaultRunLimit}) {
		t.Fatalf("runs = %q, %+v, %v", text(runs), backend.listed, err)
	}
	if details, _ := runs.Details.(map[string]any); details["latestStatus"] != automation.RunSucceeded {
		t.Fatalf("runs details = %+v", runs.Details)
	}
	if got := strings.Join(backend.calls, ", "); got != "delete a1, run a1, test a1 e1, runs" {
		t.Fatalf("calls = %s", got)
	}
}
