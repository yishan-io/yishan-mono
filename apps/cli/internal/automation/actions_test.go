package automation_test

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

func scheduleTrigger() rpc.AutomationTriggerInput {
	return rpc.AutomationTriggerInput{Source: "schedule", Schedule: &rpc.AutomationSchedule{CronExpression: nineDaily}}
}

func TestCreate_RejectsActionsWithoutWhatTheyNeed(t *testing.T) {
	h := newHarness(t)
	for name, action := range map[string]rpc.AutomationActionInput{
		"codex":       {Kind: "delegate", Delegate: &rpc.AutomationDelegate{AgentKind: "codex", Prompt: "x"}},
		"no settings": {Kind: "delegate"},
		"unknown":     {Kind: "update_task"},
	} {
		_, err := h.svc.Create(context.Background(), rpc.AutomationCreateParams{
			ProjectID: "project-1", Name: name, Trigger: scheduleTrigger(), Action: action,
		})
		if rpcErr, ok := err.(*rpc.Error); !ok || rpcErr.Code != rpc.CodeInvalidParams {
			t.Errorf("%s: err = %v", name, err)
		}
	}
}
