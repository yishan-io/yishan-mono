package mcpservers

import (
	"crypto/rand"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/nativeagent/credential"
)

func testCipher(t *testing.T) *credential.Cipher {
	t.Helper()
	key := make([]byte, credential.KeySize)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}
	cipher, err := credential.NewCipher(key)
	if err != nil {
		t.Fatal(err)
	}
	return cipher
}

// load returns the document the storage holds.
func load(t *testing.T, s sealedStorage) (string, bool) {
	t.Helper()
	var current string
	var exists bool
	err := s.WithLock(func(c string, e bool) (*string, error) {
		current, exists = c, e
		return nil, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return current, exists
}

func store(t *testing.T, s sealedStorage, document string) {
	t.Helper()
	if err := s.WithLock(func(string, bool) (*string, error) { return &document, nil }); err != nil {
		t.Fatal(err)
	}
}

func TestSealedStorage(t *testing.T) {
	agentDir := t.TempDir()
	path := filepath.Join(agentDir, sealedFile)
	s := newSealedStorage(agentDir, testCipher(t))
	if current, _ := load(t, s); current != "" && current != "{}" {
		t.Fatalf("a new storage holds %q, want no sign-ins", current)
	}

	store(t, s, `{"a":"secret"}`)

	stored, err := os.ReadFile(path)
	if err != nil || !credential.IsSealed(stored) || strings.Contains(string(stored), "secret") {
		t.Fatalf("stored = %q, %v, want it encrypted", stored, err)
	}
	if current, exists := load(t, s); !exists || current != `{"a":"secret"}` {
		t.Fatalf("read = %q, %v", current, exists)
	}

	// Sign-ins stored before encryption read as they are.
	if err := os.WriteFile(path, []byte(`{"b":1}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if current, exists := load(t, s); !exists || current != `{"b":1}` {
		t.Fatalf("plain read = %q, %v", current, exists)
	}

	// Another key's document reads as none.
	store(t, newSealedStorage(agentDir, testCipher(t)), `{"c":1}`)
	if _, exists := load(t, s); exists {
		t.Fatal("another key's document opened")
	}
}
