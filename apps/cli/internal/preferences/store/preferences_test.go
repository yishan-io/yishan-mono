package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"sync"
	"testing"

	"yishan/apps/cli/internal/platform/sqlite"
)

func TestPreferenceStore_RoundTrip(t *testing.T) {
	database := openPreferenceTestDB(t)
	store := NewPreferenceStore(database)
	ctx := context.Background()
	missing, err := store.Get(ctx, "opaque scope", "key")
	if err != nil || missing.Found || missing.Value != nil {
		t.Fatalf("missing = %+v, %v", missing, err)
	}
	for _, raw := range []string{`null`, `false`, `42`, `"text"`, `[]`, ` { "unknown": [null, true], "version": 999 ` +
		`} `} {
		written, err := store.Set(ctx, "opaque scope", "key", json.RawMessage(raw), false)
		if err != nil || !written.Found || string(written.Value) != raw {
			t.Fatalf("write = %+v, %v", written, err)
		}
		loaded, err := store.Get(ctx, "opaque scope", "key")
		if err != nil || !loaded.Found || string(loaded.Value) != raw {
			t.Fatalf("read = %+v, %v", loaded, err)
		}
	}
	for _, pair := range [][2]string{{"other", "key"}, {"opaque scope", "other"}} {
		loaded, err := store.Get(ctx, pair[0], pair[1])
		if err != nil || loaded.Found {
			t.Fatalf("isolation = %+v, %v", loaded, err)
		}
	}
}

func TestPreferenceStore_InitializeOnlyReturnsWinner(t *testing.T) {
	store := NewPreferenceStore(openPreferenceTestDB(t))
	ctx := context.Background()
	var group sync.WaitGroup
	winners := make(chan string, 16)
	for index := 0; index < cap(winners); index++ {
		group.Add(1)
		go func(index int) {
			defer group.Done()
			stored, err := store.Set(ctx, "scope", "key", json.RawMessage(fmt.Sprint(index)), true)
			if err != nil {
				t.Errorf("initialize: %v", err)
				return
			}
			winners <- string(stored.Value)
		}(index)
	}
	group.Wait()
	close(winners)
	stored, err := store.Get(ctx, "scope", "key")
	if err != nil || !stored.Found {
		t.Fatalf("winner = %+v, %v", stored, err)
	}
	for winner := range winners {
		if winner != string(stored.Value) {
			t.Fatalf("winner = %s, stored = %s", winner, stored.Value)
		}
	}
}

func TestPreferenceStore_InitializeOnlyPreservesNull(t *testing.T) {
	store := NewPreferenceStore(openPreferenceTestDB(t))
	ctx := context.Background()
	overwritten, err := store.Set(ctx, "scope", "key", json.RawMessage(`null`), false)
	if err != nil || string(overwritten.Value) != "null" {
		t.Fatalf("overwrite = %+v, %v", overwritten, err)
	}
	retained, err := store.Set(ctx, "scope", "key", json.RawMessage(`123`), true)
	if err != nil || string(retained.Value) != "null" {
		t.Fatalf("retained null = %+v, %v", retained, err)
	}
}

func openPreferenceTestDB(t *testing.T) *sql.DB {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	return database
}
