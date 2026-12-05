package task

import (
	"context"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

// Caller makes one daemon RPC call; *daemonclient.PersistentClient is one.
type Caller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// RPCBackend is the Local Task service of a daemon, reached over RPC.
type RPCBackend struct{ Caller Caller }

var _ Backend = RPCBackend{}

func call[Out any](ctx context.Context, b RPCBackend, method string, params any) (Out, error) {
	var out Out
	err := b.Caller.CallContext(ctx, method, params, &out)
	return out, err
}

func (b RPCBackend) Create(ctx context.Context, req localtask.CreateParams) (localtask.Task, error) {
	return call[localtask.Task](ctx, b, rpc.MethodLocalTaskCreate, req)
}

func (b RPCBackend) Get(ctx context.Context, req localtask.IDParams) (localtask.Task, error) {
	return call[localtask.Task](ctx, b, rpc.MethodLocalTaskGet, req)
}

func (b RPCBackend) List(ctx context.Context, req localtask.ListParams) ([]localtask.Task, error) {
	return call[[]localtask.Task](ctx, b, rpc.MethodLocalTaskList, req)
}

func (b RPCBackend) Search(ctx context.Context, req localtask.SearchParams) ([]localtask.SearchResult, error) {
	return call[[]localtask.SearchResult](ctx, b, rpc.MethodLocalTaskSearch, req)
}

func (b RPCBackend) Update(ctx context.Context, req localtask.UpdateParams) (localtask.Task, error) {
	return call[localtask.Task](ctx, b, rpc.MethodLocalTaskUpdate, req)
}

func (b RPCBackend) LinkWorkspace(
	ctx context.Context, req localtask.LinkWorkspaceParams,
) (localtask.WorkspaceLink, error) {
	return call[localtask.WorkspaceLink](ctx, b, rpc.MethodLocalTaskLinkWorkspace, req)
}

func (b RPCBackend) ReadDocument(
	ctx context.Context, req localtask.ReadDocumentParams,
) (localtask.DocumentResult, error) {
	return call[localtask.DocumentResult](ctx, b, rpc.MethodLocalTaskReadDocument, req)
}

func (b RPCBackend) WriteDocument(
	ctx context.Context, req localtask.WriteDocumentParams,
) (localtask.DocumentWriteResult, error) {
	return call[localtask.DocumentWriteResult](ctx, b, rpc.MethodLocalTaskWriteDocument, req)
}

func (b RPCBackend) AppendNote(
	ctx context.Context, req localtask.AppendNoteParams,
) (localtask.DocumentWriteResult, error) {
	return call[localtask.DocumentWriteResult](ctx, b, rpc.MethodLocalTaskAppendNote, req)
}

func (b RPCBackend) Finish(ctx context.Context, req localtask.FinishParams) (localtask.FinishResult, error) {
	return call[localtask.FinishResult](ctx, b, rpc.MethodLocalTaskFinish, req)
}

func (b RPCBackend) GetTaskTemplates(ctx context.Context, req struct{}) (localtask.TemplatesResult, error) {
	return call[localtask.TemplatesResult](ctx, b, rpc.MethodLocalTaskGetTemplates, req)
}
