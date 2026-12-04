package store

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

func openHistory(t *testing.T) *History {
	t.Helper()
	db, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "memory.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	history, err := NewHistory(db)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := NewHistory(db); err != nil {
		t.Fatalf("NewHistory on an existing table: %v", err)
	}
	return history
}

func TestHistory_RecordListAndBatch(t *testing.T) {
	h := openHistory(t)
	ctx := context.Background()
	at := time.UnixMilli(1_780_000_000_000)
	var ids []int64
	for i, change := range []Change{
		{BatchID: "b1", Op: OpCreate, Dir: "/d", Slug: "a", After: "A1"},
		{BatchID: "b1", Op: OpUpdate, Dir: "/d", Slug: "a", Before: "A1", After: "A2"},
		{BatchID: "b2", Op: OpCreate, Dir: "/other", Slug: "b", After: "B1"},
		{BatchID: "b3", Op: OpDelete, Dir: "/d", Slug: "a", Before: "A2"},
	} {
		change.At, change.Actor, change.Scope = at.Add(time.Duration(i)*time.Second), "user", "user"
		id, err := h.Record(ctx, change)
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}

	page, err := h.List(ctx, HistoryFilter{Dir: "/d", Limit: 2})
	if err != nil || len(page) != 2 || page[0].ID != ids[3] || page[1].ID != ids[1] {
		t.Fatalf("first page = %+v, %v", page, err)
	}
	older, err := h.List(ctx, HistoryFilter{Dir: "/d", BeforeID: page[1].ID})
	if err != nil || len(older) != 1 || older[0].ID != ids[0] || older[0].After != "A1" ||
		!older[0].At.Equal(at) || older[0].Op != OpCreate {
		t.Fatalf("older page = %+v, %v", older, err)
	}

	if err := h.MarkUndone(ctx, ids[1], 99); err != nil {
		t.Fatal(err)
	}
	batch, err := h.Batch(ctx, "b1")
	if err != nil || len(batch) != 2 || batch[0].ID != ids[0] || batch[1].UndoneBy != 99 {
		t.Fatalf("Batch = %+v, %v", batch, err)
	}
}
