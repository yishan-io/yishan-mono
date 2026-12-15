package store

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/agent/points"
	"yishan/apps/cli/internal/platform/sqlite"
)

func openStore(t *testing.T) *Points {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	return NewPoints(database)
}

func point(id string, createdAt int64) points.Point {
	return points.Point{ID: id, Title: id, State: points.StateOpen, MessageID: "e1", Quote: "q",
		CreatedAt: createdAt, UpdatedAt: createdAt}
}

func TestPoints_ApplySavesPointsAndMarkTogether(t *testing.T) {
	ctx := context.Background()
	store := openStore(t)
	chat := points.Chat{SessionID: "s", WorkspaceID: "w", Agent: points.AgentClaude, TranscriptPath: "/t", Mark: "e1"}
	if err := store.Apply(ctx, chat, points.Change{Saved: []points.Point{point("a", 1), point("b", 2)}}); err != nil {
		t.Fatal(err)
	}
	updated := point("a", 1)
	updated.State, updated.UpdatedAt = points.StateSettled, 5
	chat.Mark = "e9"
	change := points.Change{Saved: []points.Point{updated}, Removed: []string{"b"}}
	if err := store.Apply(ctx, chat, change); err != nil {
		t.Fatal(err)
	}
	list, err := store.List(ctx, "s")
	if err != nil || len(list) != 1 || list[0].State != points.StateSettled || list[0].SessionID != "s" {
		t.Fatalf("list = %+v, %v", list, err)
	}
	got, found, err := store.Chat(ctx, "s")
	if err != nil || !found || got != chat {
		t.Fatalf("chat = %+v, %v, %v; want %+v", got, found, err, chat)
	}
}

func TestPoints_DismissAndDeleteWithTheWorkspace(t *testing.T) {
	ctx := context.Background()
	store := openStore(t)
	chat := points.Chat{SessionID: "s", WorkspaceID: "w", Agent: points.AgentYs}
	if err := store.Apply(ctx, chat, points.Change{Saved: []points.Point{point("a", 1)}}); err != nil {
		t.Fatal(err)
	}
	if err := store.SetDismissed(ctx, "a", 7); err != nil {
		t.Fatal(err)
	}
	if got, _ := store.Get(ctx, "a"); got.DismissedAt != 7 {
		t.Fatalf("dismissed at = %d, want 7", got.DismissedAt)
	}
	if err := store.SetDismissed(ctx, "missing", 7); err == nil {
		t.Fatal("dismissing an unknown point should fail")
	}
	if err := store.DeleteWorkspace(ctx, "w"); err != nil {
		t.Fatal(err)
	}
	list, _ := store.List(ctx, "s")
	_, found, _ := store.Chat(ctx, "s")
	if len(list) != 0 || found {
		t.Fatalf("after the workspace closed: %d points, chat found %v", len(list), found)
	}
}
