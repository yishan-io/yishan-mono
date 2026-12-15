package store

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/platform/sqlite"
)

func openStore(t *testing.T) *SideQuestions {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	return NewSideQuestions(database)
}

func item(id, sessionID string, createdAt int64, exchanges ...sidequestion.Exchange) sidequestion.Item {
	return sidequestion.Item{
		ID: id, SessionID: sessionID, Quote: &sidequestion.Quote{Text: "a quote", MessageID: "m1"},
		Exchanges: exchanges, CreatedAt: createdAt,
	}
}

func create(t *testing.T, store *SideQuestions, workspaceID string, items ...sidequestion.Item) {
	t.Helper()
	for _, item := range items {
		if err := store.Create(context.Background(), item, workspaceID); err != nil {
			t.Fatal(err)
		}
	}
}

func list(t *testing.T, store *SideQuestions, sessionID string) []sidequestion.Item {
	t.Helper()
	items, err := store.List(context.Background(), sessionID)
	if err != nil {
		t.Fatal(err)
	}
	return items
}

func TestSideQuestions_ListsAChatsItemsNewestFirstWithTheirExchangesInOrder(t *testing.T) {
	store := openStore(t)
	first := sidequestion.Exchange{ID: "z", Question: "one", Answer: "1", State: sidequestion.StateDone, AskedAt: 10}
	second := sidequestion.Exchange{ID: "a", Question: "two", State: sidequestion.StateRunning, AskedAt: 20}
	older, newer := item("q1", "s1", 10, first), item("q2", "s1", 30, sidequestion.Exchange{
		ID: "e3", State: sidequestion.StateFailed, Failure: sidequestion.FailureError, ErrorMessage: "boom",
		AskedAt: 30, FinishedAt: 31,
	})
	newer.Quote = nil
	create(t, store, "w1", older, newer, item("q3", "s2", 40, sidequestion.Exchange{ID: "e4", State: "done"}))
	if err := store.AddExchange(context.Background(), "q1", second); err != nil {
		t.Fatal(err)
	}
	older.Exchanges = append(older.Exchanges, second)
	if got, want := list(t, store, "s1"), []sidequestion.Item{newer, older}; !reflect.DeepEqual(got, want) {
		t.Fatalf("items:\n got %+v\nwant %+v", got, want)
	}
	if got, err := store.Get(context.Background(), "q1"); err != nil || !reflect.DeepEqual(got, older) {
		t.Fatalf("item = %+v, %v", got, err)
	}
	if got := list(t, store, "none"); got == nil || len(got) != 0 {
		t.Fatalf("items of an unknown chat = %#v, want an empty list", got)
	}
}

func TestSideQuestions_KeepsTheFileOfADiffQuote(t *testing.T) {
	store := openStore(t)
	quoted := item("q1", "s1", 1, sidequestion.Exchange{ID: "e1", State: sidequestion.StateRunning})
	quoted.Quote = &sidequestion.Quote{Text: "-old line", File: &sidequestion.QuoteFile{
		Path: "src/a.go", Side: sidequestion.SideOld, StartLine: 4, EndLine: 4,
	}}
	create(t, store, "w1", quoted)
	if got := list(t, store, "s1"); !reflect.DeepEqual(got, []sidequestion.Item{quoted}) {
		t.Fatalf("items:\n got %+v\nwant %+v", got, quoted)
	}
}

func TestSideQuestions_DeleteTakesTheExchanges(t *testing.T) {
	store := openStore(t)
	exchange := sidequestion.Exchange{ID: "e1", State: sidequestion.StateRunning}
	create(t, store, "w1", item("q1", "s1", 1, exchange))
	if err := store.Delete(context.Background(), "q1"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Get(context.Background(), "q1"); !errors.Is(err, sidequestion.ErrNotFound) {
		t.Fatalf("get = %v, want %v", err, sidequestion.ErrNotFound)
	}
	if found, err := store.SaveExchange(context.Background(), exchange); found || err != nil {
		t.Fatalf("save after delete = %v, %v; want nothing found", found, err)
	}
}

func TestSideQuestions_DeleteWorkspaceKeepsTheOthers(t *testing.T) {
	store := openStore(t)
	create(t, store, "w1", item("q1", "s1", 1, sidequestion.Exchange{ID: "e1", State: "done"}))
	create(t, store, "w2", item("q2", "s2", 1, sidequestion.Exchange{ID: "e2", State: "done"}))
	if err := store.DeleteWorkspace(context.Background(), "w1"); err != nil {
		t.Fatal(err)
	}
	if gone, kept := list(t, store, "s1"), list(t, store, "s2"); len(gone) != 0 || len(kept) != 1 {
		t.Fatalf("items after closing w1: s1 %+v, s2 %+v", gone, kept)
	}
}

func TestSideQuestions_FailRunningLeavesAnswersAlone(t *testing.T) {
	store := openStore(t)
	create(t, store, "w1", item("q1", "s1", 1,
		sidequestion.Exchange{ID: "e1", Answer: "yes", State: sidequestion.StateDone, FinishedAt: 5},
		sidequestion.Exchange{ID: "e2", State: sidequestion.StateRunning}))
	if err := store.FailRunning(context.Background(), 9); err != nil {
		t.Fatal(err)
	}
	exchanges := list(t, store, "s1")[0].Exchanges
	if exchanges[0].State != sidequestion.StateDone || exchanges[0].FinishedAt != 5 {
		t.Fatalf("answered exchange = %+v", exchanges[0])
	}
	if exchanges[1].State != sidequestion.StateFailed ||
		exchanges[1].Failure != sidequestion.FailureInterrupted || exchanges[1].FinishedAt != 9 {
		t.Fatalf("running exchange = %+v", exchanges[1])
	}
}
