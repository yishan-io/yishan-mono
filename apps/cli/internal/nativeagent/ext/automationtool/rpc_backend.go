package automationtool

import (
	"context"

	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/rpc"
)

// Caller makes one daemon RPC call; *daemonclient.PersistentClient is one.
type Caller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// RPCBackend is the automation service of a daemon, reached over RPC.
type RPCBackend struct{ Caller Caller }

var _ Backend = RPCBackend{}

func call[Out any](ctx context.Context, b RPCBackend, method string, params any) (Out, error) {
	var out Out
	err := b.Caller.CallContext(ctx, method, params, &out)
	return out, err
}

func (b RPCBackend) List(ctx context.Context, req rpc.AutomationListParams) ([]automation.Automation, error) {
	return call[[]automation.Automation](ctx, b, rpc.MethodAutomationList, req)
}

func (b RPCBackend) Get(ctx context.Context, req rpc.AutomationRefParams) (automation.Automation, error) {
	return call[automation.Automation](ctx, b, rpc.MethodAutomationGet, req)
}

func (b RPCBackend) Create(ctx context.Context, req rpc.AutomationCreateParams) (automation.Automation, error) {
	return call[automation.Automation](ctx, b, rpc.MethodAutomationCreate, req)
}

func (b RPCBackend) Update(ctx context.Context, req rpc.AutomationUpdateParams) (automation.Automation, error) {
	return call[automation.Automation](ctx, b, rpc.MethodAutomationUpdate, req)
}

func (b RPCBackend) SetStatus(
	ctx context.Context,
	req rpc.AutomationSetStatusParams,
) (automation.Automation, error) {
	return call[automation.Automation](ctx, b, rpc.MethodAutomationSetStatus, req)
}

func (b RPCBackend) Delete(ctx context.Context, req rpc.AutomationRefParams) (rpc.OKResult, error) {
	return call[rpc.OKResult](ctx, b, rpc.MethodAutomationDelete, req)
}

func (b RPCBackend) ListRuns(ctx context.Context, req rpc.AutomationListRunsParams) ([]automation.Run, error) {
	return call[[]automation.Run](ctx, b, rpc.MethodAutomationListRuns, req)
}

func (b RPCBackend) RunNow(ctx context.Context, req rpc.AutomationRefParams) (automation.RunNowResult, error) {
	return call[automation.RunNowResult](ctx, b, rpc.MethodAutomationRunNow, req)
}

func (b RPCBackend) Test(ctx context.Context, req rpc.AutomationTestParams) (automation.RunNowResult, error) {
	return call[automation.RunNowResult](ctx, b, rpc.MethodAutomationTest, req)
}
