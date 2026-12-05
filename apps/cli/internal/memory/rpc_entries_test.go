package memory

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/store"
	"yishan/apps/cli/internal/rpc"
)

func callRouter[T any](t *testing.T, router *rpc.Router, method string, params string) (T, error) {
	t.Helper()
	var out T
	response, err := router.Call(context.Background(), nil, method, json.RawMessage(params))
	if err != nil {
		return out, err
	}
	raw, err := json.Marshal(response)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatal(err)
	}
	return out, nil
}

func TestEntryRPC_SaveListHistoryAndUndo(t *testing.T) {
	f := newServiceFixture(t)
	router := rpc.NewRouter()
	f.svc.Register(router)

	saved, err := callRouter[EntryView](t, router, rpc.MethodMemorySave,
		`{"scope":"project","projectId":"p1","type":"convention","title":"Review rule","body":"Two reviewers."}`)
	if err != nil || saved.Slug != "review-rule" || saved.Status != entry.StatusActive {
		t.Fatalf("memory.save = %+v, %v", saved, err)
	}
	listed, err := callRouter[[]EntryView](t, router, rpc.MethodMemoryList, `{"scope":"project","projectId":"p1"}`)
	if err != nil || len(listed) != 1 || listed[0].Body != "Two reviewers." {
		t.Fatalf("memory.list = %+v, %v", listed, err)
	}
	changes, err := callRouter[[]ChangeView](t, router, rpc.MethodMemoryHistory, `{"scope":"project","projectId":"p1"}`)
	if err != nil || len(changes) != 1 || changes[0].Op != store.OpCreate || changes[0].Actor != ActorUser {
		t.Fatalf("memory.history = %+v, %v", changes, err)
	}
	undo, err := callRouter[UndoResult](t, router, rpc.MethodMemoryUndo, `{"batchId":"`+changes[0].BatchID+`"}`)
	if err != nil || undo.BatchID == "" {
		t.Fatalf("memory.undo = %+v, %v", undo, err)
	}
	_, err = callRouter[EntryView](t, router, rpc.MethodMemoryGet,
		`{"scope":"project","projectId":"p1","slug":"review-rule"}`)
	if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeNotFound {
		t.Fatalf("memory.get after undo = %v, want not found", err)
	}
}

func TestEntryRPC_MapsTypedErrors(t *testing.T) {
	f := newServiceFixture(t)
	router := rpc.NewRouter()
	f.svc.Register(router)
	_, err := callRouter[EntryView](t, router, rpc.MethodMemorySave,
		`{"scope":"project","projectId":"p1","type":"opinion","title":"t","body":"b"}`)
	if !errors.Is(err, entry.ErrInvalid) {
		t.Fatalf("memory.save with a bad type = %v, want ErrInvalid", err)
	}
	if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
		t.Fatalf("mapped = %+v", mapped)
	}
}
