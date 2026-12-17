package memory

import (
	"context"

	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/rpc"
)

// registerEntries binds the entry, search, render and history methods.
func (s *Service) registerEntries(router *rpc.Router) {
	rpc.Register(router, rpc.MethodMemoryList, s.listRPC)
	rpc.Register(router, rpc.MethodMemoryGet, s.getRPC)
	rpc.Register(router, rpc.MethodMemorySave, s.saveRPC)
	rpc.Register(router, rpc.MethodMemorySupersede, s.supersedeRPC)
	rpc.Register(router, rpc.MethodMemoryDelete, s.deleteRPC)
	rpc.Register(router, rpc.MethodMemorySearch, s.searchRPC)
	rpc.Register(router, rpc.MethodMemoryRender, s.renderRPC)
	rpc.Register(router, rpc.MethodMemoryRecordToolUse, s.recordToolUseRPC)
	rpc.Register(router, rpc.MethodMemoryHistory, s.historyRPC)
	rpc.Register(router, rpc.MethodMemoryUndo, s.undoRPC)
	rpc.RegisterNoParams(router, rpc.MethodMemoryReconcile, s.reconcileRPC)
}

// errUnavailable answers calls on a service that could not be built.
var errUnavailable = rpc.NewError(rpc.CodeServerError, "memory service not available")

func (s *Service) listRPC(ctx context.Context, p ListParams) ([]EntryView, error) {
	if s == nil {
		return nil, errUnavailable
	}
	entries, err := s.List(ctx, p.target(), p.IncludeSuperseded)
	if err != nil {
		return nil, err
	}
	views := make([]EntryView, 0, len(entries))
	for _, e := range entries {
		views = append(views, entryView(e))
	}
	return views, nil
}

func (s *Service) getRPC(ctx context.Context, p EntryParams) (EntryView, error) {
	if s == nil {
		return EntryView{}, errUnavailable
	}
	e, err := s.Get(ctx, p.target(), p.Slug)
	return entryView(e), err
}

func (s *Service) saveRPC(ctx context.Context, p SaveParams) (EntryView, error) {
	if s == nil {
		return EntryView{}, errUnavailable
	}
	e, err := s.Save(ctx, SaveRequest{
		Origin: p.origin(), Target: p.target(), Slug: p.Slug, Type: p.Type, Title: p.Title, Body: p.Body,
		Source: p.Source, Pinned: p.Pinned,
	})
	return entryView(e), err
}

func (s *Service) supersedeRPC(ctx context.Context, p SupersedeParams) (EntryView, error) {
	if s == nil {
		return EntryView{}, errUnavailable
	}
	e, err := s.Supersede(ctx, p.origin(), p.target(), p.Slug, p.By)
	return entryView(e), err
}

func (s *Service) deleteRPC(ctx context.Context, p DeleteParams) (rpc.OKResult, error) {
	if s == nil {
		return rpc.OKResult{}, errUnavailable
	}
	if err := s.Delete(ctx, p.origin(), p.target(), p.Slug); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) searchRPC(ctx context.Context, p SearchParams) ([]index.SearchResult, error) {
	if s == nil {
		return nil, errUnavailable
	}
	results, err := s.Search(ctx, SearchRequest{
		Query: p.Query, ProjectID: p.ProjectID, RemoteHost: p.RemoteHost,
		IncludeSuperseded: p.IncludeSuperseded, Limit: p.Limit,
	})
	if results == nil && err == nil {
		results = []index.SearchResult{}
	}
	return results, err
}

func (s *Service) renderRPC(ctx context.Context, p RenderParams) (RenderResult, error) {
	if s == nil {
		return RenderResult{}, errUnavailable
	}
	text, err := s.Render(ctx, RenderRequest{
		ProjectID: p.ProjectID, RemoteHost: p.RemoteHost, Budget: p.Budget, Caller: p.caller(),
	})
	return RenderResult{Text: text}, err
}

func (s *Service) recordToolUseRPC(ctx context.Context, p RecordToolUseParams) (rpc.OKResult, error) {
	if s == nil {
		return rpc.OKResult{}, errUnavailable
	}
	err := s.RecordToolUse(ctx, ToolUse{
		Caller: p.caller(), ProjectID: p.ProjectID, Tool: p.Tool, ResultCount: p.ResultCount, Failed: p.Failed,
	})
	return rpc.OKResult{OK: err == nil}, err
}

func (s *Service) historyRPC(ctx context.Context, p HistoryParams) ([]ChangeView, error) {
	if s == nil {
		return nil, errUnavailable
	}
	changes, err := s.History(ctx, p.target(), p.BeforeID, p.Limit)
	if err != nil {
		return nil, err
	}
	views := make([]ChangeView, 0, len(changes))
	for _, c := range changes {
		views = append(views, changeView(c))
	}
	return views, nil
}

func (s *Service) undoRPC(ctx context.Context, p UndoParams) (UndoResult, error) {
	if s == nil {
		return UndoResult{}, errUnavailable
	}
	batchID, err := s.Undo(ctx, p.BatchID)
	return UndoResult{BatchID: batchID}, err
}

func (s *Service) reconcileRPC(ctx context.Context) (ReconcileResult, error) {
	if s == nil {
		return ReconcileResult{}, errUnavailable
	}
	result, err := s.ReconcileAll(ctx)
	return ReconcileResult{
		Inserted: result.Inserted, Updated: result.Updated, Deleted: result.Deleted, Invalid: len(result.Invalid),
	}, err
}
