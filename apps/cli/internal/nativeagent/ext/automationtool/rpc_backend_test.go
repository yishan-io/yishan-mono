package automationtool

import (
	"context"
	"slices"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

// recordingCaller answers every call with an empty result, recording the
// methods.
type recordingCaller struct {
	methods []string
}

func (c *recordingCaller) CallContext(_ context.Context, method string, _ any, _ any) error {
	c.methods = append(c.methods, method)
	return nil
}

func TestTheRPCBackendCallsTheAutomationMethods(t *testing.T) {
	caller := &recordingCaller{}
	b := RPCBackend{Caller: caller}
	ctx := context.Background()
	_, _ = b.List(ctx, rpc.AutomationListParams{ProjectID: "p1"})
	_, _ = b.Get(ctx, rpc.AutomationRefParams{})
	_, _ = b.Create(ctx, rpc.AutomationCreateParams{})
	_, _ = b.Update(ctx, rpc.AutomationUpdateParams{})
	_, _ = b.SetStatus(ctx, rpc.AutomationSetStatusParams{})
	_, _ = b.Delete(ctx, rpc.AutomationRefParams{})
	_, _ = b.ListRuns(ctx, rpc.AutomationListRunsParams{})
	_, _ = b.RunNow(ctx, rpc.AutomationRefParams{})
	_, _ = b.Test(ctx, rpc.AutomationTestParams{})
	want := []string{
		rpc.MethodAutomationList, rpc.MethodAutomationGet, rpc.MethodAutomationCreate, rpc.MethodAutomationUpdate,
		rpc.MethodAutomationSetStatus, rpc.MethodAutomationDelete, rpc.MethodAutomationListRuns,
		rpc.MethodAutomationRunNow, rpc.MethodAutomationTest,
	}
	if !slices.Equal(caller.methods, want) {
		t.Fatalf("methods = %v, want %v", caller.methods, want)
	}
}
