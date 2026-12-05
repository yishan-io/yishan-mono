package app

import (
	"context"
	"errors"
	"testing"

	"yishan/apps/cli/internal/scheduledjob"
)

func TestScheduledAgents_FailsTheYishanAgentWhileItIsOff(t *testing.T) {
	agents := scheduledAgents{}
	_, err := agents.run(context.Background(), scheduledjob.AgentRequest{AgentKind: "ys", Prompt: "p"})
	if !errors.Is(err, scheduledjob.ErrAgentUnavailable) {
		t.Fatalf("err = %v, want ErrAgentUnavailable", err)
	}
}
