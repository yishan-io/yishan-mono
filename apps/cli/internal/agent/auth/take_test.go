package auth

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestTakeEntriesRemovesOnlyWhatWasTaken(t *testing.T) {
	store, dir := newTestStore(t)
	path := filepath.Join(dir, authFileName)
	if err := store.TakeEntries(func(map[string]json.RawMessage) ([]string, error) { return []string{"x"}, nil }); err != nil {
		t.Fatalf("a missing file: %v", err)
	}
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("TakeEntries created auth.json")
	}
	content := `{"openai-codex":{"type":"oauth","refresh":"r"},"deepseek":{"type":"api_key","key":"sk"}}`
	seedAuthFile(t, dir, content)
	if err := store.TakeEntries(func(entries map[string]json.RawMessage) ([]string, error) {
		if len(entries) != 2 {
			t.Fatalf("entries = %v", entries)
		}
		return []string{"openai-codex"}, nil
	}); err != nil {
		t.Fatal(err)
	}
	var after map[string]json.RawMessage
	raw, _ := os.ReadFile(path)
	if err := json.Unmarshal(raw, &after); err != nil || len(after) != 1 || after["deepseek"] == nil {
		t.Fatalf("after = %s, %v", raw, err)
	}
	failed := errors.New("store failed")
	if err := store.TakeEntries(func(map[string]json.RawMessage) ([]string, error) { return []string{"deepseek"}, failed }); !errors.Is(err, failed) {
		t.Fatalf("err = %v", err)
	}
	if raw2, _ := os.ReadFile(path); string(raw2) != string(raw) {
		t.Fatal("a failed take changed auth.json")
	}
}
