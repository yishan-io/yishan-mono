package automation

import (
	"context"

	automationsvc "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/rpc"
)

// backend calls the daemon's automation methods.
type backend struct {
	conn daemonclient.Conn
}

func call[Out any](ctx context.Context, b backend, method string, params any) (Out, error) {
	var out Out
	err := b.conn.CallContext(ctx, method, params, &out)
	return out, err
}

func (b backend) List(ctx context.Context, req rpc.AutomationListParams) ([]automationsvc.Automation, error) {
	return call[[]automationsvc.Automation](ctx, b, rpc.MethodAutomationList, req)
}

func (b backend) Get(ctx context.Context, req rpc.AutomationRefParams) (automationsvc.Automation, error) {
	return call[automationsvc.Automation](ctx, b, rpc.MethodAutomationGet, req)
}

func (b backend) Create(ctx context.Context, req rpc.AutomationCreateParams) (automationsvc.Automation, error) {
	return call[automationsvc.Automation](ctx, b, rpc.MethodAutomationCreate, req)
}

func (b backend) Update(ctx context.Context, req rpc.AutomationUpdateParams) (automationsvc.Automation, error) {
	return call[automationsvc.Automation](ctx, b, rpc.MethodAutomationUpdate, req)
}

func (b backend) SetStatus(
	ctx context.Context,
	req rpc.AutomationSetStatusParams,
) (automationsvc.Automation, error) {
	return call[automationsvc.Automation](ctx, b, rpc.MethodAutomationSetStatus, req)
}

func (b backend) Delete(ctx context.Context, req rpc.AutomationRefParams) (rpc.OKResult, error) {
	return call[rpc.OKResult](ctx, b, rpc.MethodAutomationDelete, req)
}

func (b backend) ListRuns(ctx context.Context, req rpc.AutomationListRunsParams) ([]automationsvc.Run, error) {
	return call[[]automationsvc.Run](ctx, b, rpc.MethodAutomationListRuns, req)
}

func (b backend) RunNow(ctx context.Context, req rpc.AutomationRefParams) (automationsvc.RunNowResult, error) {
	return call[automationsvc.RunNowResult](ctx, b, rpc.MethodAutomationRunNow, req)
}

func (b backend) Test(ctx context.Context, req rpc.AutomationTestParams) (automationsvc.RunNowResult, error) {
	return call[automationsvc.RunNowResult](ctx, b, rpc.MethodAutomationTest, req)
}
