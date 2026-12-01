package credential

import (
	"context"
	"errors"
	"maps"
	"strings"
	"sync"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
)

type fakeBackend struct {
	mu      sync.Mutex
	blobs   map[string][]byte
	calls   []string
	saveErr error
	onSave  func()
}

func newFakeBackend() *fakeBackend { return &fakeBackend{blobs: map[string][]byte{}} }

func (b *fakeBackend) LoadAll(context.Context) (map[string][]byte, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.calls = append(b.calls, "loadAll")
	return maps.Clone(b.blobs), nil
}

func (b *fakeBackend) Save(_ context.Context, providerID string, credentialJSON []byte) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.calls = append(b.calls, "save:"+providerID)
	if b.onSave != nil {
		b.onSave()
	}
	if b.saveErr != nil {
		return b.saveErr
	}
	b.blobs[providerID] = credentialJSON
	return nil
}

func (b *fakeBackend) Delete(_ context.Context, providerID string) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.calls = append(b.calls, "delete:"+providerID)
	delete(b.blobs, providerID)
	return nil
}

func (b *fakeBackend) callCount() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return len(b.calls)
}

func openStore(t *testing.T, backend *fakeBackend) *Store {
	t.Helper()
	store, err := Open(t.Context(), backend)
	if err != nil {
		t.Fatal(err)
	}
	return store
}

func readKey(t *testing.T, store *Store, providerID string) string {
	t.Helper()
	credential, err := store.Read(t.Context(), providerID)
	if err != nil {
		t.Fatal(err)
	}
	if credential == nil {
		return ""
	}
	return credential.Key
}

func TestReadsAreServedFromMemory(t *testing.T) {
	backend := newFakeBackend()
	backend.blobs["deepseek"] = []byte(`{"type":"api_key","key":"sk-1"}`)
	store := openStore(t, backend)
	for range 600 {
		if readKey(t, store, "deepseek") != "sk-1" {
			t.Fatal("wrong key")
		}
	}
	if _, err := store.List(t.Context()); err != nil {
		t.Fatal(err)
	}
	if calls := backend.callCount(); calls != 1 {
		t.Fatalf("backend calls = %d, want only the initial load", calls)
	}
}

func TestSaveAPIKeyWritesThroughAndSurvivesReopen(t *testing.T) {
	backend := newFakeBackend()
	if err := openStore(
		t,
		backend,
	).SaveAPIKey(t.Context(), "deepseek", "sk-2", map[string]string{"REGION": "x"}); err != nil {
		t.Fatal(err)
	}
	reopened := openStore(t, backend)
	credential, err := reopened.Read(t.Context(), "deepseek")
	if err != nil || credential == nil || credential.Key != "sk-2" || credential.Env["REGION"] != "x" {
		t.Fatalf("after reopen = %+v, %v", credential, err)
	}
}

func TestFailedWriteLeavesMemoryUnchanged(t *testing.T) {
	backend := newFakeBackend()
	backend.blobs["deepseek"] = []byte(`{"type":"api_key","key":"old"}`)
	store := openStore(t, backend)
	backend.saveErr = errors.New("disk full")
	if err := store.SaveAPIKey(t.Context(), "deepseek", "new", nil); !errors.Is(err, backend.saveErr) {
		t.Fatalf("err = %v, want the backend error", err)
	}
	if got := readKey(t, store, "deepseek"); got != "old" {
		t.Fatalf("memory changed to %q after a failed write", got)
	}
}

func TestPersistedChangeCommitsEvenIfContextEnds(t *testing.T) {
	backend := newFakeBackend()
	store := openStore(t, backend)
	ctx, cancel := context.WithCancel(t.Context())
	backend.onSave = cancel // the caller gives up right after the write landed
	_, err := store.Modify(ctx, "openai-codex", func(*ai.Credential) (*ai.Credential, error) {
		return &ai.Credential{Type: ai.CredentialOAuth, Access: "a2", Refresh: "rotated"}, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	credential, _ := store.Read(t.Context(), "openai-codex")
	if credential == nil || credential.Refresh != "rotated" {
		t.Fatalf("memory = %+v, want the rotated refresh token", credential)
	}
}

func TestModifyRejectsAnEndedContextBeforeWriting(t *testing.T) {
	backend := newFakeBackend()
	store := openStore(t, backend)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := store.SaveAPIKey(ctx, "deepseek", "k", nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v", err)
	}
	if calls := backend.callCount(); calls != 1 {
		t.Fatalf("backend calls = %d, want no write", calls)
	}
}

func TestReadResolvesConfigurationValuesButStoresThemRaw(t *testing.T) {
	t.Setenv("YS_TEST_PROVIDER_KEY", "sk-from-env")
	backend := newFakeBackend()
	store := openStore(t, backend)
	if err := store.SaveAPIKey(t.Context(), "deepseek", "$YS_TEST_PROVIDER_KEY", nil); err != nil {
		t.Fatal(err)
	}
	if got := readKey(t, store, "deepseek"); got != "sk-from-env" {
		t.Fatalf("Read key = %q, want the resolved value", got)
	}
	if stored := string(
		backend.blobs["deepseek"],
	); !strings.Contains(stored, "$YS_TEST_PROVIDER_KEY") ||
		strings.Contains(stored, "sk-from-env") {
		t.Fatalf("backend holds %s, want the unresolved reference", stored)
	}
}

func TestOAuthCredentialRoundTripsExactly(t *testing.T) {
	backend := newFakeBackend()
	original := ai.Credential{Type: ai.CredentialOAuth, Access: "acc", Refresh: "ref", AccountID: "acct-1"}
	original.SetExpiresMillis(1795854979902.5)
	if _, err := openStore(
		t,
		backend,
	).Modify(t.Context(), "openai-codex", func(*ai.Credential) (*ai.Credential, error) {
		return &original, nil
	}); err != nil {
		t.Fatal(err)
	}
	got, err := openStore(t, backend).Read(t.Context(), "openai-codex")
	if err != nil || got == nil || got.ExpiresMillis() != original.ExpiresMillis() || got.Refresh != "ref" ||
		got.AccountID != "acct-1" {
		t.Fatalf("after reopen = %+v (expires %v), %v", got, got.ExpiresMillis(), err)
	}
}

func TestDeleteRemovesFromBackendAndMemory(t *testing.T) {
	backend := newFakeBackend()
	backend.blobs["deepseek"] = []byte(`{"type":"api_key","key":"k"}`)
	store := openStore(t, backend)
	if err := store.Delete(t.Context(), "deepseek"); err != nil {
		t.Fatal(err)
	}
	if readKey(t, store, "deepseek") != "" || backend.blobs["deepseek"] != nil {
		t.Fatal("credential survived Delete")
	}
}

func TestOpenSkipsRowsThatDoNotDecode(t *testing.T) {
	backend := newFakeBackend()
	backend.blobs["broken"] = []byte(`not json`)
	backend.blobs["deepseek"] = []byte(`{"type":"api_key","key":"k"}`)
	store := openStore(t, backend)
	infos, err := store.List(t.Context())
	if err != nil || len(infos) != 1 || infos[0].ProviderID != "deepseek" {
		t.Fatalf("List = %+v, %v", infos, err)
	}
	if backend.blobs["broken"] == nil {
		t.Fatal("Open deleted the undecodable row")
	}
}

func TestSaveAPIKeyValidatesInput(t *testing.T) {
	store := openStore(t, newFakeBackend())
	var invalid *InvalidCredentialError
	if err := store.SaveAPIKey(t.Context(), "deepseek", "", nil); !errors.As(err, &invalid) {
		t.Fatalf("err = %v", err)
	}
}
