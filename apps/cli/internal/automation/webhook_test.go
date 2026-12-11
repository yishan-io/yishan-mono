package automation_test

import (
	"context"
	"reflect"
	"strings"
	"testing"

	domain "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"
)

func delegateAction() rpc.AutomationActionInput {
	return rpc.AutomationActionInput{Kind: "delegate", Delegate: &rpc.AutomationDelegate{
		AgentKind: "ys", Prompt: "{{event.hook}}: {{event.body}}",
	}}
}

func webhookParams(hookIDs ...string) rpc.AutomationCreateParams {
	return rpc.AutomationCreateParams{
		ProjectID: "project-1", Name: "On alert", Action: delegateAction(),
		Trigger: rpc.AutomationTriggerInput{
			Source: "webhook", Filters: &rpc.AutomationTriggerFilters{HookIDs: hookIDs},
		},
	}
}

func (h *testHarness) createWebhook(t *testing.T, hookIDs ...string) domain.Automation {
	t.Helper()
	created, err := h.svc.Create(context.Background(), webhookParams(hookIDs...))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	return created
}

func (h *testHarness) receive(t *testing.T, hookID, delivery string) eventhub.Ingested {
	t.Helper()
	ingested, err := h.hub.Ingest(context.Background(), eventhub.Event{
		Source: "webhook", Type: "webhook.received", Subject: hookID + "/" + delivery, DedupeKey: hookID + delivery,
		Payload: []byte(`{"hook":"Alerts","contentType":"text/plain","body":"disk full"}`),
	})
	if err != nil {
		t.Fatalf("ingest: %v", err)
	}
	return ingested
}

func TestWebhookTrigger_RunsOnItsOwnWebhooksOnly(t *testing.T) {
	h := newHarness(t)
	job := h.createWebhook(t, "hook-1", "hook-1")
	if job.Trigger.Type != "webhook.received" || job.NextFireAt != nil || job.Trigger.Schedule != nil ||
		!reflect.DeepEqual(job.Trigger.Filters.HookIDs, []string{"hook-1"}) {
		t.Fatalf("created = %+v", job)
	}
	if other := h.receive(t, "hook-2", "a"); len(other.Runs) != 0 {
		t.Fatalf("another webhook started %+v", other.Runs)
	}
	run := waitForRun(t, h, job.ID, h.receive(t, "hook-1", "a").Runs[0].ID)
	if run.Status != domain.RunSucceeded || !strings.Contains(h.delegated[0].Prompt, "disk full") {
		t.Fatalf("run = %+v", run)
	}
	events, err := h.svc.RecentEvents(context.Background(), rpc.AutomationListRunsParams{AutomationID: job.ID})
	if err != nil || len(events) != 1 || events[0].Subject != "hook-1/a" {
		t.Fatalf("recent events = %+v, %v; want those of hook-1", events, err)
	}
}

func TestWebhookTrigger_RunsForEveryRequestOfABurst(t *testing.T) {
	h := newHarness(t)
	job := h.createWebhook(t, "hook-1")
	var started []eventhub.Run
	for _, delivery := range []string{"a", "b", "c", "d", "e", "f", "g"} {
		started = append(started, h.receive(t, "hook-1", delivery).Runs...)
	}
	if len(started) != 7 {
		t.Fatalf("started %d runs, want 7", len(started))
	}
	for _, run := range started {
		if got := waitForRun(t, h, job.ID, run.ID); got.Status != domain.RunSucceeded {
			t.Fatalf("run = %+v, want succeeded", got)
		}
	}
}

func TestWebhookTrigger_RunsOnItsEventTypesOnly(t *testing.T) {
	h := newHarness(t)
	params := webhookParams("hook-1")
	params.Trigger.Filters.EventTypes = []string{" build.failed ", "deploy.failed", "build.failed"}
	job, err := h.svc.Create(context.Background(), params)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if want := []string{"build.failed", "deploy.failed"}; !reflect.DeepEqual(job.Trigger.Filters.EventTypes, want) {
		t.Fatalf("event types = %q, want %q", job.Trigger.Filters.EventTypes, want)
	}
	for eventType, want := range map[string]int{
		"build.failed": 1, "deploy.failed": 1, "build.succeeded": 0, "build": 0, "": 0,
	} {
		ingested, err := h.hub.Ingest(context.Background(), eventhub.Event{
			Source: "webhook", Type: "webhook.received", Subject: "hook-1/" + eventType, DedupeKey: "d" + eventType,
			Payload: []byte(`{"hook":"CI","type":"` + eventType + `","contentType":"application/json","body":"x"}`),
		})
		if err != nil || len(ingested.Runs) != want {
			t.Errorf("type %q started %d runs, %v; want %d", eventType, len(ingested.Runs), err, want)
		}
	}
}

func TestWebhookTrigger_CreateRefusesWhatItCannotRun(t *testing.T) {
	h := newHarness(t)
	agentRun := webhookParams("hook-1")
	agentRun.Action = rpc.AutomationActionInput{Kind: "agent_run", AgentRun: &rpc.AutomationAgentRun{Prompt: "p"}}
	noFilters := webhookParams("hook-1")
	noFilters.Trigger.Filters = nil
	for want, params := range map[string]rpc.AutomationCreateParams{
		"agent_run":            agentRun,
		"needs trigger":        noFilters,
		"filters.hookIds":      webhookParams(),
		"empty value":          webhookParams(""),
		"webhook not found: x": webhookParams("hook-1", "x"),
	} {
		_, err := h.svc.Create(context.Background(), params)
		if err == nil || rpc.MapError(err).Code != rpc.CodeInvalidParams || !strings.Contains(err.Error(), want) {
			t.Errorf("err = %v, want invalid params about %q", err, want)
		}
	}
}

func TestWebhookTrigger_UpdateKeepsARevokedWebhookUntilTheTriggerChanges(t *testing.T) {
	h := newHarness(t)
	job := h.createWebhook(t, "hook-1")
	h.hooks = []string{"hook-2"} // hook-1 is revoked
	update := func(params rpc.AutomationUpdateParams) (domain.Automation, error) {
		params.AutomationID = job.ID
		return h.svc.Update(context.Background(), params)
	}
	filters := func(id string) *rpc.AutomationTriggerPatch {
		return &rpc.AutomationTriggerPatch{Filters: &rpc.AutomationTriggerFilters{HookIDs: []string{id}}}
	}
	renamed, err := update(rpc.AutomationUpdateParams{Name: new("Renamed")})
	if err != nil || renamed.Name != "Renamed" || renamed.Trigger.Filters.HookIDs[0] != "hook-1" {
		t.Fatalf("rename = %+v, %v", renamed, err)
	}
	if _, err := update(rpc.AutomationUpdateParams{Trigger: filters("hook-1")}); err == nil {
		t.Fatal("expected a revoked webhook to be refused")
	}
	moved, err := update(rpc.AutomationUpdateParams{Trigger: filters("hook-2")})
	if err != nil || moved.Trigger.Filters.HookIDs[0] != "hook-2" {
		t.Fatalf("move = %+v, %v", moved, err)
	}
	for _, status := range []string{domain.StatusPaused, domain.StatusActive} {
		if _, err := h.svc.SetStatus(context.Background(), rpc.AutomationSetStatusParams{
			AutomationID: job.ID, Status: status,
		}); err != nil {
			t.Fatalf("set %s: %v", status, err)
		}
	}
}

func TestUpdate_RefusesSettingsOfAnotherTriggerOrAction(t *testing.T) {
	h := newHarness(t)
	onWebhook := h.createWebhook(t, "hook-1")
	onSchedule := h.create(t, spec{Name: "Job", Prompt: "p", Cron: nineDaily})
	agentRun := &rpc.AutomationAgentRunPatch{Prompt: new("p")}
	for name, params := range map[string]rpc.AutomationUpdateParams{
		"a schedule for a webhook": {AutomationID: onWebhook.ID, Trigger: &rpc.AutomationTriggerPatch{
			Schedule: &rpc.AutomationSchedulePatch{CronExpression: new(nineDaily)},
		}},
		"filters for a schedule": {AutomationID: onSchedule.ID, Trigger: &rpc.AutomationTriggerPatch{
			Filters: &rpc.AutomationTriggerFilters{HookIDs: []string{"hook-1"}},
		}},
		"an agent run for a delegate": {AutomationID: onWebhook.ID,
			Action: &rpc.AutomationActionPatch{AgentRun: agentRun}},
		"a webhook's switch to agent_run": {AutomationID: onWebhook.ID,
			Action: &rpc.AutomationActionPatch{Kind: new("agent_run"), AgentRun: agentRun}},
	} {
		if _, err := h.svc.Update(context.Background(), params); err == nil ||
			rpc.MapError(err).Code != rpc.CodeInvalidParams {
			t.Errorf("%s: err = %v, want invalid params", name, err)
		}
	}
}

func TestTest_RefusesAnEventOfAnotherWebhook(t *testing.T) {
	h := newHarness(t)
	job := h.createWebhook(t, "hook-1")
	for _, hookID := range []string{"hook-1", "hook-2"} {
		h.receive(t, hookID, "a")
	}
	events, err := h.store.RecentEvents(context.Background(), "webhook", "webhook.received", 10)
	if err != nil || len(events) != 2 {
		t.Fatalf("events = %+v, %v", events, err)
	}
	for _, event := range events {
		_, err := h.svc.Test(context.Background(), rpc.AutomationTestParams{AutomationID: job.ID, EventID: event.ID})
		if refused := err != nil; refused != strings.HasPrefix(event.Subject, "hook-2/") {
			t.Fatalf("test with an event of %s: err = %v", event.Subject, err)
		}
	}
}
