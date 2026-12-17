package memory

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/rpc"
)

// Caller makes one daemon RPC call; *daemonclient.PersistentClient is one.
type Caller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// RPCBackend is the memory service of a daemon, reached over RPC.
type RPCBackend struct{ Caller Caller }

var _ Backend = RPCBackend{}

func call[Out any](ctx context.Context, b RPCBackend, method string, params any) (Out, error) {
	var out Out
	err := b.Caller.CallContext(ctx, method, params, &out)
	return out, err
}

// RenderContent asks for the rendered block and strips its <memory> tag.
func (b RPCBackend) RenderContent(ctx context.Context, req memory.RenderRequest) (string, error) {
	result, err := call[memory.RenderResult](ctx, b, rpc.MethodMemoryRender, memory.RenderParams{
		CallerParams: callerParams(req.Caller),
		ProjectID:    req.ProjectID, RemoteHost: req.RemoteHost, Budget: req.Budget,
	})
	return unwrapRendered(result.Text), err
}

// RecordToolUse sends one tool call to the daemon's usage log.
func (b RPCBackend) RecordToolUse(ctx context.Context, use memory.ToolUse) error {
	_, err := call[rpc.OKResult](ctx, b, rpc.MethodMemoryRecordToolUse, memory.RecordToolUseParams{
		CallerParams: callerParams(use.Caller), ProjectID: use.ProjectID, Tool: use.Tool,
		ResultCount: use.ResultCount, Failed: use.Failed,
	})
	return err
}

func callerParams(c memory.Caller) memory.CallerParams {
	return memory.CallerParams{Agent: c.Agent, SessionID: c.SessionID}
}

func (b RPCBackend) Search(ctx context.Context, req memory.SearchRequest) ([]index.SearchResult, error) {
	return call[[]index.SearchResult](ctx, b, rpc.MethodMemorySearch, memory.SearchParams{
		Query: req.Query, ProjectID: req.ProjectID, RemoteHost: req.RemoteHost,
		IncludeSuperseded: req.IncludeSuperseded, Limit: req.Limit,
	})
}

func (b RPCBackend) Get(ctx context.Context, t memory.Target, slug string) (entry.Entry, error) {
	view, err := call[memory.EntryView](ctx, b, rpc.MethodMemoryGet, memory.EntryParams{
		TargetParams: targetParams(t), Slug: slug,
	})
	return entryFromView(view), err
}

func (b RPCBackend) Save(ctx context.Context, req memory.SaveRequest) (entry.Entry, error) {
	view, err := call[memory.EntryView](ctx, b, rpc.MethodMemorySave, memory.SaveParams{
		TargetParams: targetParams(req.Target), OriginParams: originParams(req.Origin),
		Slug: req.Slug, Type: req.Type, Title: req.Title, Body: req.Body, Source: req.Source, Pinned: req.Pinned,
	})
	return entryFromView(view), err
}

func (b RPCBackend) Supersede(
	ctx context.Context, origin memory.Origin, t memory.Target, slug string, by string,
) (entry.Entry, error) {
	view, err := call[memory.EntryView](ctx, b, rpc.MethodMemorySupersede, memory.SupersedeParams{
		TargetParams: targetParams(t), OriginParams: originParams(origin), Slug: slug, By: by,
	})
	return entryFromView(view), err
}

func targetParams(t memory.Target) memory.TargetParams {
	return memory.TargetParams{Scope: t.Scope, ProjectID: t.ProjectID}
}

func originParams(o memory.Origin) memory.OriginParams {
	return memory.OriginParams{Actor: o.Actor, BatchID: o.BatchID}
}

func entryFromView(v memory.EntryView) entry.Entry {
	return entry.Entry{
		Slug: v.Slug, Type: v.Type, Title: v.Title, Created: v.Created, Updated: v.Updated, Source: v.Source,
		Status: v.Status, SupersededBy: v.SupersededBy, Pinned: v.Pinned, Body: v.Body,
	}
}

// unwrapRendered turns memory.render's tagged block back into its content.
func unwrapRendered(text string) string {
	text = strings.TrimSuffix(text, "\n")
	text = strings.TrimPrefix(text, "<memory>\n")
	return strings.TrimSuffix(text, "\n</memory>")
}
