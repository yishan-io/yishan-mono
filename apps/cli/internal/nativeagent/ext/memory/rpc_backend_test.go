package memory

import (
	"context"
	"encoding/json"
	"slices"
	"testing"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/rpc"
)

// memoryCaller answers each memory method with a fixed result, recording the
// methods and params.
type memoryCaller struct {
	methods []string
	params  []any
}

func (c *memoryCaller) CallContext(_ context.Context, method string, params any, out any) error {
	c.methods, c.params = append(c.methods, method), append(c.params, params)
	var result any = memory.EntryView{Slug: "use-bun", Type: entry.TypeDecision, Title: "Use bun",
		Status: entry.StatusActive, Body: "Bun runs the scripts."}
	switch method {
	case rpc.MethodMemoryRender:
		result = memory.RenderResult{Text: "<memory>\n- Use bun\n</memory>\n"}
	case rpc.MethodMemorySearch:
		result = []map[string]any{{"source": "entry", "slug": "use-bun"}}
	}
	raw, _ := json.Marshal(result)
	return json.Unmarshal(raw, out)
}

func TestTheRPCBackendCallsTheMemoryMethods(t *testing.T) {
	caller := &memoryCaller{}
	b := RPCBackend{Caller: caller}
	ctx := t.Context()
	project := memory.Target{Scope: memory.ScopeProject, ProjectID: "p1"}
	origin := memory.Origin{Actor: memory.ActorAgent, BatchID: "b1"}

	sessionCaller := memory.Caller{Agent: memory.AgentClaude, SessionID: "s1"}
	rendered, _ := b.RenderContent(ctx, memory.RenderRequest{ProjectID: "p1", Caller: sessionCaller})
	results, _ := b.Search(ctx, memory.SearchRequest{Query: "bun", ProjectID: "p1", Limit: 5})
	got, _ := b.Get(ctx, project, "use-bun")
	_, _ = b.Save(ctx, memory.SaveRequest{Origin: origin, Target: project, Title: "Use bun", Source: "agent"})
	_, _ = b.Supersede(ctx, origin, project, "use-npm", "use-bun")
	_ = b.RecordToolUse(ctx, memory.ToolUse{Caller: sessionCaller, ProjectID: "p1", Tool: memory.ToolSearch,
		ResultCount: 3})

	want := []string{rpc.MethodMemoryRender, rpc.MethodMemorySearch, rpc.MethodMemoryGet, rpc.MethodMemorySave,
		rpc.MethodMemorySupersede, rpc.MethodMemoryRecordToolUse}
	if !slices.Equal(caller.methods, want) {
		t.Fatalf("methods = %v, want %v", caller.methods, want)
	}
	if rendered != "- Use bun" {
		t.Fatalf("rendered = %q, want the block without its tag", rendered)
	}
	if len(results) != 1 || results[0].Slug != "use-bun" {
		t.Fatalf("results = %+v", results)
	}
	if got.Slug != "use-bun" || got.Body != "Bun runs the scripts." || got.Status != entry.StatusActive {
		t.Fatalf("Get = %+v", got)
	}
	saved := caller.params[3].(memory.SaveParams)
	if saved.Actor != memory.ActorAgent || saved.BatchID != "b1" || saved.ProjectID != "p1" ||
		saved.Scope != memory.ScopeProject || saved.Source != "agent" {
		t.Fatalf("save params = %+v", saved)
	}
	if render := caller.params[0].(memory.RenderParams); render.Agent != "claude" || render.SessionID != "s1" {
		t.Fatalf("render params = %+v", render)
	}
	use := caller.params[5].(memory.RecordToolUseParams)
	if use.Agent != "claude" || use.SessionID != "s1" || use.Tool != "search" || use.ResultCount != 3 {
		t.Fatalf("record params = %+v", use)
	}
	superseded := caller.params[4].(memory.SupersedeParams)
	if superseded.Slug != "use-npm" || superseded.By != "use-bun" || superseded.Actor != memory.ActorAgent {
		t.Fatalf("supersede params = %+v", superseded)
	}
}

func TestTheRPCBackendRendersNoMemoryAsEmpty(t *testing.T) {
	if got := unwrapRendered(""); got != "" {
		t.Fatalf("unwrapRendered(\"\") = %q", got)
	}
}
