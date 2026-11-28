package sqlite

import (
	"context"
	"slices"
	"testing"
)

func TestAgentCredentialStore_SaveLoadDelete(t *testing.T) {
	store := NewAgentCredentialStore(openTestDB(t).database)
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

func TestAgentCredentialStore_ImportOnce(t *testing.T) {
	store := NewAgentCredentialStore(openTestDB(t).database)
	ctx := context.Background()
	if err := store.Save(ctx, "deepseek", []byte(`{"key":"kept"}`)); err != nil {
		t.Fatal(err)
	}
	source := map[string][]byte{"deepseek": []byte(`{"key":"imported"}`), "openrouter": []byte(`{"key":"new"}`)}
	imported, err := store.ImportOnce(ctx, "file-a", source)
	if err != nil || !slices.Equal(imported, []string{"openrouter"}) {
		t.Fatalf("first import = %v, %v; want only the missing provider", imported, err)
	}
	if all, _ := store.LoadAll(ctx); string(all["deepseek"]) != `{"key":"kept"}` {
		t.Fatalf("import overwrote an existing credential: %q", all["deepseek"])
	}
	if err := store.Delete(ctx, "openrouter"); err != nil {
		t.Fatal(err)
	}
	if again, err := store.ImportOnce(ctx, "file-a", source); err != nil || again != nil {
		t.Fatalf("second import = %v, %v; want nothing", again, err)
	}
	if all, _ := store.LoadAll(ctx); all["openrouter"] != nil {
		t.Fatal("a deleted credential came back from a repeated import")
	}
	if other, err := store.ImportOnce(ctx, "file-b", source); err != nil || !slices.Equal(other, []string{"openrouter"}) {
		t.Fatalf("other source import = %v, %v", other, err)
	}
}
