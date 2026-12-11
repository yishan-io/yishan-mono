package automation_test

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	domain "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/rpc"
)

const nineDaily = "0 9 * * *"

func TestRegister_RegistersTypedAutomationMethods(t *testing.T) {
	router := rpc.NewRouter()
	var service *domain.Service
	service.Register(router)
	methods := router.Methods()
	if len(methods) != 11 {
		t.Fatalf("registered methods = %d, want 11", len(methods))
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
	automation := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily, Model: &original, Command: &original})
	router := rpc.NewRouter()
	h.svc.Register(router)
	for _, test := range []struct {
		fields string
		want   *string
	}{
		{`"name":"renamed"`, &original},
		{`"action":{"agentRun":{"model":"changed","command":"changed"}}`, &changed},
		{`"action":{"agentRun":{"model":null,"command":null}}`, nil},
	} {
		t.Run(test.fields, func(t *testing.T) {
			payload := `{"automationId":"` + automation.ID + `",` + test.fields + `}`
			response, err := router.Call(context.Background(), nil, rpc.MethodAutomationUpdate,
				json.RawMessage(payload))
			if err != nil {
				t.Fatal(err)
			}
			agent := response.(domain.Automation).Action.AgentRun
			if !reflect.DeepEqual(agent.Model, test.want) || !reflect.DeepEqual(agent.Command, test.want) {
				t.Fatalf("model/command = %v/%v, want %v", agent.Model, agent.Command, test.want)
			}
		})
	}
}

func TestRegisteredUpdate_RejectsInvalidNullableValues(t *testing.T) {
	router := rpc.NewRouter()
	var service *domain.Service
	service.Register(router)
	for _, field := range []string{`"model":true`, `"command":[]`} {
		payload := `{"automationId":"a-1","action":{"agentRun":{` + field + `}}}`
		_, err := router.Call(context.Background(), nil, rpc.MethodAutomationUpdate, json.RawMessage(payload))
		if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Fatalf("%s invalid nullable value: %v", field, err)
		}
	}
}

func TestCreate_ValidatesAndSchedulesTheFirstRun(t *testing.T) {
	h := newHarness(t)
	automation := h.create(t, spec{Name: " Nightly ", Prompt: "check", Cron: nineDaily, NodeID: "node-1"})
	schedule, agent := automation.Trigger.Schedule, automation.Action.AgentRun
	if automation.Name != "Nightly" || agent.AgentKind != domain.DefaultAgentKind || schedule.Timezone != "UTC" ||
		schedule.CatchUp != "none" || automation.Status != domain.StatusActive ||
		automation.Trigger.Type != "schedule.due" || automation.Action.Kind != "agent_run" {
		t.Fatalf("unexpected defaults: %#v", automation)
	}
	if automation.NextFireAt == nil || *automation.NextFireAt != "2026-11-29T09:00:00.000Z" {
		t.Fatalf("unexpected next fire %v", automation.NextFireAt)
	}
	if h.refreshes != 1 {
		t.Fatalf("expected the schedule to be refreshed, got %d", h.refreshes)
	}
	for _, sp := range []spec{
		{Name: "x", Prompt: "p", Cron: "bad"},
		{Name: "x", Prompt: "p", Cron: "* * * * *", Timezone: "Mars/Base"},
		{Name: "x", Prompt: "p", Cron: "* * * * *", AgentKind: "unknown"},
		{Name: "x", Prompt: "p", Cron: "* * * * *", NodeID: "other-node"},
		{Name: "x", Prompt: "p", Cron: "* * * * *", CatchUp: "all"},
		{ProjectID: "missing", Name: "x", Prompt: "p", Cron: "* * * * *"},
	} {
		if _, err := h.svc.Create(context.Background(), sp.params()); err == nil {
			t.Fatalf("expected %#v to be rejected", sp)
		}
	}
	unknownTrigger := spec{Name: "x", Prompt: "p", Cron: "* * * * *"}.params()
	unknownTrigger.Trigger.Source = "github"
	if _, err := h.svc.Create(context.Background(), unknownTrigger); err == nil {
		t.Fatal("expected an unknown trigger to be rejected")
	}
}

func TestSetStatusUpdateAndDelete(t *testing.T) {
	h := newHarness(t)
	automation := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	paused, err := h.svc.SetStatus(context.Background(),
		rpc.AutomationSetStatusParams{AutomationID: automation.ID, Status: domain.StatusPaused})
	if err != nil || paused.Status != domain.StatusPaused {
		t.Fatalf("pause: %#v %v", paused, err)
	}
	every, model, latest := "*/5 * * * *", "gpt", "latest"
	updated, err := h.svc.Update(context.Background(), rpc.AutomationUpdateParams{
		AutomationID: automation.ID,
		Trigger: &rpc.AutomationTriggerPatch{Schedule: &rpc.AutomationSchedulePatch{
			CronExpression: &every, CatchUp: &latest,
		}},
		Action: &rpc.AutomationActionPatch{AgentRun: &rpc.AutomationAgentRunPatch{
			Model: rpc.OptionalNullable{Set: true, Value: &model},
		}},
	})
	if err != nil || *updated.NextFireAt != "2026-11-28T10:05:00.000Z" || *updated.Action.AgentRun.Model != "gpt" ||
		updated.Trigger.Schedule.CatchUp != "latest" || updated.Action.AgentRun.Prompt != "p" {
		t.Fatalf("update must reschedule a changed cron and keep other fields: %#v %v", updated, err)
	}
	if _, err := h.svc.SetStatus(context.Background(),
		rpc.AutomationSetStatusParams{AutomationID: automation.ID, Status: "deleted"}); err == nil {
		t.Fatal("expected an unknown status to be rejected")
	}
	resumed, _ := h.svc.SetStatus(context.Background(),
		rpc.AutomationSetStatusParams{AutomationID: automation.ID, Status: domain.StatusActive})
	if resumed.Status != domain.StatusActive {
		t.Fatalf("resume: %#v", resumed)
	}
	if _, err := h.svc.Delete(context.Background(), rpc.AutomationRefParams{AutomationID: automation.ID}); err != nil {
		t.Fatalf("delete: %v", err)
	}
	listed, _ := h.svc.List(context.Background(), rpc.AutomationListParams{})
	if len(listed) != 0 {
		t.Fatalf("deleted automation must be gone: %#v", listed)
	}
	if got := strings.Join(h.changes, " "); got != "created updated updated updated deleted" {
		t.Fatalf("changes = %s", got)
	}
}

func TestRunNow_RunsAPausedAutomationAndRecordsTheResult(t *testing.T) {
	h := newHarness(t)
	automation := h.create(t, spec{Name: "Job", Prompt: "fail", Cron: nineDaily})
	if _, err := h.svc.SetStatus(context.Background(), rpc.AutomationSetStatusParams{
		AutomationID: automation.ID, Status: domain.StatusPaused,
	}); err != nil {
		t.Fatalf("pause: %v", err)
	}
	h.changes = nil
	run := runOnce(t, h, automation)
	h.hub.Close()                                                  // waits for the run's last change
	if got := strings.Join(h.changes, " "); got != "run run run" { // created, started, finished
		t.Fatalf("changes = %s", got)
	}
	if len(h.agentRuns) != 1 || !strings.HasPrefix(h.agentRuns[0], "ys:fail@") {
		t.Fatalf("expected exactly one agent run, got %v", h.agentRuns)
	}
	if run.Status != domain.RunFailed || *run.ErrorCode != "AGENT_EXECUTION_FAILED" ||
		*run.ResponseBody != "partial" || run.Event.Source != "manual" || run.Event.Type != "manual.run" ||
		run.Event.OccurredAt != "2026-11-28T10:00:30.000Z" || *run.Prompt != "fail" {
		t.Fatalf("unexpected run: %#v", run)
	}
	stored, _ := h.svc.Get(context.Background(), rpc.AutomationRefParams{AutomationID: automation.ID})
	if stored.LastRun == nil || stored.LastRun.Status != domain.RunFailed || stored.LastRun.FinishedAt == nil ||
		*stored.LastRun.ErrorCode != "AGENT_EXECUTION_FAILED" || stored.LastFiredAt != nil {
		t.Fatalf("last-run summary not derived: %#v", stored)
	}
}

func TestRunNow_FailsWhenTheProjectHasNoCheckoutHere(t *testing.T) {
	h := newHarness(t)
	automation := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	if _, err := h.database.Exec(`DELETE FROM workspaces WHERE id = 'primary-1'`); err != nil {
		t.Fatalf("remove checkout: %v", err)
	}
	run := runOnce(t, h, automation)
	if run.Status != domain.RunFailed || *run.ErrorCode != "PROJECT_PATH_MISSING" || len(h.agentRuns) != 0 {
		t.Fatalf("expected a path failure without running the agent: %#v", run)
	}
}

func TestRunNow_FailsWithoutTheHub(t *testing.T) {
	h := newHarness(t)
	automation := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	svc := domain.NewService(domain.Deps{Store: h.store, NodeID: "node-1"})
	if _, err := svc.RunNow(context.Background(), rpc.AutomationRefParams{AutomationID: automation.ID}); err == nil {
		t.Fatal("expected RunNow to fail without the hub")
	}
}

func TestList_ShowsRulesOfOtherTriggersWithoutTheirSettings(t *testing.T) {
	h := newHarness(t)
	if _, err := h.database.Exec(`INSERT INTO hub_rules (id, project_id, node_id, name, trigger_source,
		trigger_type, action_kind, created_at, updated_at)
		VALUES ('other', 'project-1', 'node-1', 'PR', 'github', 'pull_request.checks_failed', 'notify', '', '')`,
	); err != nil {
		t.Fatalf("seed rule: %v", err)
	}
	automations, err := h.svc.List(context.Background(), rpc.AutomationListParams{})
	if err != nil || len(automations) != 1 {
		t.Fatalf("List = %#v, %v", automations, err)
	}
	if got := automations[0]; got.Trigger.Source != "github" || got.Trigger.Schedule != nil ||
		got.Action.AgentRun != nil {
		t.Fatalf("unexpected automation: %#v", got)
	}
	name := "renamed"
	if _, err := h.svc.Update(context.Background(),
		rpc.AutomationUpdateParams{AutomationID: "other", Name: &name}); err == nil {
		t.Fatal("expected an automation of an unknown kind to be read-only")
	}
}
