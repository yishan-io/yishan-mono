package automation_test

import (
	"context"
	"testing"

	domain "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/rpc"
)

func scheduleTrigger() rpc.AutomationTriggerInput {
	return rpc.AutomationTriggerInput{Source: "schedule", Schedule: &rpc.AutomationSchedule{CronExpression: nineDaily}}
}

func TestNotify_RunsOnAScheduleWithItsTitle(t *testing.T) {
	h := newHarness(t)
	created, err := h.svc.Create(context.Background(), rpc.AutomationCreateParams{
		ProjectID: "project-1", Name: "Stand-up", Trigger: scheduleTrigger(),
		Action: rpc.AutomationActionInput{Kind: "notify", Notify: &rpc.AutomationNotify{
			Title: " Stand-up at {{event.occurredAt}} ",
		}},
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if created.Action.Notify == nil || created.Action.Notify.Title != "Stand-up at {{event.occurredAt}}" ||
		created.Action.AgentRun != nil || created.NextFireAt == nil {
		t.Fatalf("created %#v", created)
	}
	run := runOnce(t, h, created)
	if run.Status != domain.RunSucceeded || run.ResponseBody == nil || *run.ResponseBody == "" {
		t.Fatalf("run = %#v", run)
	}
}

func TestCreate_RejectsActionsWithoutWhatTheyNeed(t *testing.T) {
	h := newHarness(t)
	for name, action := range map[string]rpc.AutomationActionInput{
		"empty notify": {Kind: "notify", Notify: &rpc.AutomationNotify{}},
		"codex":        {Kind: "delegate", Delegate: &rpc.AutomationDelegate{AgentKind: "codex", Prompt: "x"}},
		"no settings":  {Kind: "delegate"},
		"unknown":      {Kind: "update_task"},
	} {
		_, err := h.svc.Create(context.Background(), rpc.AutomationCreateParams{
			ProjectID: "project-1", Name: name, Trigger: scheduleTrigger(), Action: action,
		})
		if rpcErr, ok := err.(*rpc.Error); !ok || rpcErr.Code != rpc.CodeInvalidParams {
			t.Errorf("%s: err = %v", name, err)
		}
	}
}
