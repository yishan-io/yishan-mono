package credential

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// rawBackend is a fakeBackend that also records one-time imports.
type rawBackend struct {
	*fakeBackend
	imported map[string]bool
}

func newRawBackend() *rawBackend {
	return &rawBackend{fakeBackend: newFakeBackend(), imported: map[string]bool{}}
}

func (b *rawBackend) ImportOnce(ctx context.Context, source string, credentials map[string][]byte) ([]string, error) {
	if b.imported[source] {
		return nil, nil
	}
	b.imported[source] = true
	var names []string
	for providerID, value := range credentials {
		if _, exists := b.blobs[providerID]; exists {
			continue // like INSERT OR IGNORE: a provider keeps its credential
		}
		if err := b.Save(ctx, providerID, value); err != nil {
			return nil, err
		}
		names = append(names, providerID)
	}
	return names, nil
}

func testCipher(t *testing.T, fill byte) *Cipher {
	t.Helper()
	c, err := NewCipher(bytes.Repeat([]byte{fill}, KeySize))
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestCipherRoundTripsAndBindsTheProvider(t *testing.T) {
	c := testCipher(t, 1)
	sealed, err := c.Seal("deepseek", []byte(`{"type":"api_key","key":"sk-secret"}`))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(sealed, []byte("sk-secret")) || !IsSealed(sealed) {
		t.Fatalf("sealed = %s", sealed)
	}
	plain, err := c.Open("deepseek", sealed)
	if err != nil || string(plain) != `{"type":"api_key","key":"sk-secret"}` {
		t.Fatalf("open = %s, %v", plain, err)
	}
	if _, err := c.Open("openrouter", sealed); err == nil {
		t.Fatal("a credential opened under another provider")
	}
	if _, err := testCipher(t, 2).Open("deepseek", sealed); err == nil {
		t.Fatal("a credential opened with another key")
	}
	if _, err := c.Open("deepseek", []byte(`{"type":"api_key"}`)); !errors.Is(err, errNotSealed) {
		t.Fatalf("plaintext: %v", err)
	}
}

func TestStoreOverASealedBackendKeepsOnlyCiphertext(t *testing.T) {
	raw := newRawBackend()
	raw.blobs["legacy"] = []byte(`{"type":"api_key","key":"sk-legacy"}`)
	sealed := NewSealedBackend(raw, testCipher(t, 1))
	store, err := Open(t.Context(), sealed)
	if err != nil {
		t.Fatal(err)
	}
	if err := store.SaveAPIKey(t.Context(), "deepseek", "sk-new", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := ImportAuthFile(t.Context(), sealed, writeAuthFile(t, `{"openrouter":{"type":"api_key","key":"sk-imported"}}`)); err != nil {
		t.Fatal(err)
	}
	for providerID, value := range raw.blobs {
		if !IsSealed(value) || strings.Contains(string(value), "sk-") {
			t.Errorf("%s stored as %s", providerID, value)
		}
	}
	reopened, err := Open(t.Context(), NewSealedBackend(raw, testCipher(t, 1)))
	if err != nil {
		t.Fatal(err)
	}
	for providerID, key := range map[string]string{"legacy": "sk-legacy", "deepseek": "sk-new", "openrouter": "sk-imported"} {
		if got := readKey(t, reopened, providerID); got != key {
			t.Errorf("%s key = %q, want %q", providerID, got, key)
		}
	}
}

func TestSealedBackendSkipsCredentialsItCannotDecrypt(t *testing.T) {
	raw := newRawBackend()
	if err := NewSealedBackend(raw, testCipher(t, 1)).Save(t.Context(), "deepseek", []byte(`{"type":"api_key","key":"sk"}`)); err != nil {
		t.Fatal(err)
	}
	loaded, err := NewSealedBackend(raw, testCipher(t, 2)).LoadAll(t.Context())
	if err != nil || len(loaded) != 0 {
		t.Fatalf("loaded = %v, %v", loaded, err)
	}
	if _, ok := raw.blobs["deepseek"]; !ok {
		t.Fatal("an undecryptable credential was deleted")
	}
}

func writeAuthFile(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "auth.json")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}
