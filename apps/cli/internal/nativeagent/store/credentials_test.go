package store

import (
	"context"
	"database/sql"
	"slices"
	"testing"

	"yishan/apps/cli/internal/platform/sqlite"
)

func TestCredentials_SaveLoadDelete(t *testing.T) {
	store := NewCredentials(openTestDB(t))
	ctx := context.Background()
	if all, err := store.LoadAll(ctx); err != nil || len(all) != 0 {
		t.Fatalf("empty store = %v, %v", all, err)
	}
	for _, payload := range []string{`{"type":"api_key","key":"a"}`, `{"type":"api_key","key":"b"}`} {
		if err := store.Save(ctx, "deepseek", []byte(payload)); err != nil {
			t.Fatal(err)
		}
	}
	if err := store.Save(ctx, "openrouter", []byte(`{"type":"api_key","key":"c"}`)); err != nil {
		t.Fatal(err)
	}
	all, err := store.LoadAll(ctx)
	if err != nil || len(all) != 2 || string(all["deepseek"]) != `{"type":"api_key","key":"b"}` {
		t.Fatalf("after saves = %q, %v", all, err)
	}
	for range 2 { // deleting twice is a no-op
		if err := store.Delete(ctx, "deepseek"); err != nil {
			t.Fatal(err)
		}
	}
	if all, _ := store.LoadAll(ctx); len(all) != 1 || all["openrouter"] == nil {
		t.Fatalf("after delete = %q", all)
	}
}

func TestCredentials_ImportIfEmpty(t *testing.T) {
	store := NewCredentials(openTestDB(t))
	ctx := context.Background()
	source := map[string][]byte{"deepseek": []byte(`{"key":"imported"}`), "openrouter": []byte(`{"key":"new"}`)}
	imported, err := store.ImportIfEmpty(ctx, source)
	if err != nil || !slices.Equal(imported, []string{"deepseek", "openrouter"}) {
		t.Fatalf("first import = %v, %v", imported, err)
	}
	if err := store.Delete(ctx, "openrouter"); err != nil {
		t.Fatal(err)
	}
	// The store has a credential now, so nothing is imported, not even the deleted one.
	if again, err := store.ImportIfEmpty(ctx, source); err != nil || again != nil {
		t.Fatalf("second import = %v, %v; want nothing", again, err)
	}
	if all, _ := store.LoadAll(ctx); all["openrouter"] != nil || string(all["deepseek"]) != `{"key":"imported"}` {
		t.Fatalf("after a second import = %q", all)
	}
}

func TestMigrationDropsTheCredentialImportTable(t *testing.T) {
	database := openTestDB(t)
	var tables int
	const query = `SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='agent_credential_imports'`
	if err := database.QueryRow(query).
		Scan(&tables); err != nil {
		t.Fatal(err)
	}
	if tables != 0 {
		t.Fatal("agent_credential_imports still exists")
	}
}

func openTestDB(t *testing.T) *sql.DB {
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
