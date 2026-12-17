package usagelog

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/platform/sqlite"
)

func TestStoreAppendsRendersAndToolUses(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	store := New(database)
	at := time.UnixMilli(1_800_000_000_000)
	caller := memory.Caller{Agent: memory.AgentYishan, SessionID: "s1"}
	if err := store.RecordRender(t.Context(), memory.RenderUse{
		At: at, Caller: caller, ProjectID: "p1", Budget: 8000, Chars: 400, Tokens: 100,
		Pinned:  memory.SectionUse{Tokens: 10, Full: 1},
		User:    memory.SectionUse{Tokens: 30, Full: 2, Listed: 1},
		Project: memory.SectionUse{Tokens: 60, Listed: 5, Omitted: 4},
	}); err != nil {
		t.Fatal(err)
	}
	if err := store.RecordToolUse(t.Context(), memory.ToolUse{
		At: at, Caller: caller, ProjectID: "p1", Tool: memory.ToolSearch, Failed: true,
	}); err != nil {
		t.Fatal(err)
	}

	var row struct {
		at                                  int64
		session, agent, project             string
		tokens, user, full, listed, omitted int
	}
	if err := database.QueryRow(`SELECT at, session_id, agent, project_id, total_tokens, user_tokens,
		entries_full, entries_listed, entries_omitted FROM memory_renders`).Scan(&row.at, &row.session, &row.agent,
		&row.project, &row.tokens, &row.user, &row.full, &row.listed, &row.omitted); err != nil {
		t.Fatal(err)
	}
	if row.at != at.UnixMilli() || row.session != "s1" || row.agent != "ys" || row.project != "p1" ||
		row.tokens != 100 || row.user != 30 || row.full != 3 || row.listed != 6 || row.omitted != 4 {
		t.Fatalf("render row = %+v", row)
	}
	var tool string
	var results, failed int
	if err := database.QueryRow(`SELECT tool, result_count, failed FROM memory_tool_uses`).Scan(&tool, &results,
		&failed); err != nil {
		t.Fatal(err)
	}
	if tool != "search" || results != 0 || failed != 1 {
		t.Fatalf("tool row = %s %d %d", tool, results, failed)
	}
}

func TestNewWithoutADatabaseIsNil(t *testing.T) {
	if New(nil) != nil {
		t.Fatal("New(nil) must be nil")
	}
}
