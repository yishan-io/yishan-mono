package task

import (
	"context"
	"strings"
	"testing"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

// recordingCaller answers every call with an empty result.
type recordingCaller struct{ methods []string }

func (c *recordingCaller) CallContext(_ context.Context, method string, _ any, _ any) error {
	c.methods = append(c.methods, method)
	return nil
}

func TestTheRPCBackendCallsTheLocalTaskMethods(t *testing.T) {
	caller := &recordingCaller{}
	b := RPCBackend{Caller: caller}
	ctx := context.Background()
	_, _ = b.Create(ctx, localtask.CreateParams{})
	_, _ = b.Get(ctx, localtask.IDParams{})
	_, _ = b.List(ctx, localtask.ListParams{})
	_, _ = b.Search(ctx, localtask.SearchParams{})
	_, _ = b.Update(ctx, localtask.UpdateParams{})
	_, _ = b.LinkWorkspace(ctx, localtask.LinkWorkspaceParams{})
	_, _ = b.ReadDocument(ctx, localtask.ReadDocumentParams{})
	_, _ = b.WriteDocument(ctx, localtask.WriteDocumentParams{})
	_, _ = b.AppendNote(ctx, localtask.AppendNoteParams{})
	_, _ = b.Finish(ctx, localtask.FinishParams{})
	_, _ = b.GetTaskTemplates(ctx, struct{}{})
	want := []string{
		rpc.MethodLocalTaskCreate, rpc.MethodLocalTaskGet, rpc.MethodLocalTaskList, rpc.MethodLocalTaskSearch,
		rpc.MethodLocalTaskUpdate, rpc.MethodLocalTaskLinkWorkspace, rpc.MethodLocalTaskReadDocument,
		rpc.MethodLocalTaskWriteDocument, rpc.MethodLocalTaskAppendNote, rpc.MethodLocalTaskFinish,
		rpc.MethodLocalTaskGetTemplates,
	}
	if strings.Join(caller.methods, " ") != strings.Join(want, " ") {
		t.Fatalf("methods = %v", caller.methods)
	}
}
