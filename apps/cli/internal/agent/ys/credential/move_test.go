package credential

import (
	"encoding/json"
	"errors"
	"maps"
	"testing"
)

// fakeAuthFile is an auth.json in memory.
type fakeAuthFile struct{ entries map[string]json.RawMessage }

func (f *fakeAuthFile) TakeEntries(take func(map[string]json.RawMessage) ([]string, error)) error {
	taken, err := take(maps.Clone(f.entries))
	if err != nil {
		return err
	}
	for _, provider := range taken {
		delete(f.entries, provider)
	}
	return nil
}

func newFakeAuthFile() *fakeAuthFile {
	return &fakeAuthFile{entries: map[string]json.RawMessage{
		"openai-codex": json.RawMessage(`{"type":"oauth","access":"a1","refresh":"r1","expires":1}`),
		"anthropic":    json.RawMessage(`{"type":"oauth","access":"a2","refresh":"r2","expires":1}`),
		"deepseek":     json.RawMessage(`{"type":"api_key","key":"sk"}`),
	}}
}

func TestMoveOAuthCredentialsMovesSignInsOnce(t *testing.T) {
	raw, file := newRawBackend(), newFakeAuthFile()
	raw.blobs["anthropic"] = []byte(`{"type":"oauth","access":"mine","refresh":"mine","expires":1}`)
	moved, err := MoveOAuthCredentials(t.Context(), raw, file, "/pi/auth.json")
	if err != nil {
		t.Fatal(err)
	}
	// anthropic already had a credential here, so pi keeps its own.
	if len(moved) != 1 || moved[0] != "openai-codex" {
		t.Fatalf("moved = %v", moved)
	}
	if _, left := file.entries["openai-codex"]; left {
		t.Fatal("the moved sign-in is still in auth.json")
	}
	for _, kept := range []string{"anthropic", "deepseek"} {
		if _, ok := file.entries[kept]; !ok {
			t.Fatalf("%s was removed from auth.json", kept)
		}
	}
	// A sign-in pi gets later is not taken again.
	file.entries["openai-codex"] = json.RawMessage(`{"type":"oauth","access":"a3","refresh":"r3","expires":1}`)
	moved, err = MoveOAuthCredentials(t.Context(), raw, file, "/pi/auth.json")
	if err != nil || len(moved) != 0 {
		t.Fatalf("second move = %v, %v", moved, err)
	}
	if _, ok := file.entries["openai-codex"]; !ok {
		t.Fatal("a later pi sign-in was taken")
	}
}

func TestMoveOAuthCredentialsLeavesTheFileWhenStoringFails(t *testing.T) {
	raw, file := newRawBackend(), newFakeAuthFile()
	raw.saveErr = errors.New("disk full")
	if _, err := MoveOAuthCredentials(t.Context(), raw, file, "/pi/auth.json"); err == nil {
		t.Fatal("a failed store reported success")
	}
	if len(file.entries) != 3 {
		t.Fatalf("auth.json changed: %v", file.entries)
	}
}
