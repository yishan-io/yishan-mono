package credential

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
)

// fakeImporter records what each source imported; done marks sources that
// were imported before, which import nothing again.
type fakeImporter struct {
	bySource    map[string]map[string][]byte
	credentials map[string][]byte
	done        map[string]bool
	calls       int
}

func (i *fakeImporter) ImportOnce(_ context.Context, source string, credentials map[string][]byte) ([]string, error) {
	i.calls++
	if i.done[source] {
		return nil, nil
	}
	if i.bySource == nil {
		i.bySource, i.credentials = map[string]map[string][]byte{}, map[string][]byte{}
	}
	i.bySource[source] = credentials
	for id, value := range credentials {
		i.credentials[id] = value
	}
	ids := make([]string, 0, len(credentials))
	for id := range credentials {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	return ids, nil
}

// piAuthJSON has the shapes pi writes: API keys (one with env, one with the
// legacy apiKey field), an OAuth credential, and an entry that is not one.
const piAuthJSON = `{
  "deepseek": {"type": "api_key", "key": "sk-d"},
  "amazon-bedrock": {"type": "api_key", "env": {"AWS_PROFILE": "dev"}},
  "openrouter": {"type": "api_key", "apiKey": "sk-legacy"},
  "openai-codex": {"type": "oauth", "access": "acc", "refresh": "ref", "expires": 1795854979902, "accountId": "acct"},
  "junk": 42
}`

func TestImportAuthFileReadsPiFormat(t *testing.T) {
	path := filepath.Join(t.TempDir(), "auth.json")
	if err := os.WriteFile(path, []byte(piAuthJSON), 0o600); err != nil {
		t.Fatal(err)
	}
	importer := &fakeImporter{}
	imported, err := ImportAuthFile(t.Context(), importer, path)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"amazon-bedrock", "deepseek", "openai-codex", "openrouter"}; !slices.Equal(imported, want) {
		t.Fatalf("imported %v, want %v (junk skipped)", imported, want)
	}
	if len(importer.bySource["auth-file:"+path]) != 3 || len(importer.bySource["auth-file-oauth:"+path]) != 1 {
		t.Fatalf("sources = %v", importer.bySource)
	}
	decoded := func(id string) ai.Credential {
		var credential ai.Credential
		if err := json.Unmarshal(importer.credentials[id], &credential); err != nil {
			t.Fatal(err)
		}
		return credential
	}
	if got := decoded("openrouter"); got.Key != "sk-legacy" {
		t.Fatalf("legacy apiKey not normalised: %+v", got)
	}
	if got := decoded("openai-codex"); got.Type != ai.CredentialOAuth || got.Refresh != "ref" || got.Access != "acc" {
		t.Fatalf("OAuth credential not copied: %+v", got)
	}
	if got := decoded("amazon-bedrock"); got.Env["AWS_PROFILE"] != "dev" {
		t.Fatalf("env lost: %+v", got)
	}
	if after, _ := os.ReadFile(path); string(after) != piAuthJSON {
		t.Fatal("import modified the source file")
	}
}

func TestImportAuthFileCopiesSignInsForAProfileThatImportedAPIKeysBefore(t *testing.T) {
	path := filepath.Join(t.TempDir(), "auth.json")
	if err := os.WriteFile(path, []byte(piAuthJSON), 0o600); err != nil {
		t.Fatal(err)
	}
	importer := &fakeImporter{done: map[string]bool{"auth-file:" + path: true}}
	imported, err := ImportAuthFile(t.Context(), importer, path)
	if err != nil || !slices.Equal(imported, []string{"openai-codex"}) {
		t.Fatalf("imported = %v, %v", imported, err)
	}
}

func TestImportAuthFileIgnoresAMissingFile(t *testing.T) {
	importer := &fakeImporter{}
	imported, err := ImportAuthFile(t.Context(), importer, filepath.Join(t.TempDir(), "missing.json"))
	if err != nil || imported != nil || importer.calls != 0 {
		t.Fatalf("imported=%v err=%v calls=%d, want a no-op that records nothing", imported, err, importer.calls)
	}
}

func TestImportAuthFileRejectsAMalformedFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "auth.json")
	if err := os.WriteFile(path, []byte(`{`), 0o600); err != nil {
		t.Fatal(err)
	}
	importer := &fakeImporter{}
	if _, err := ImportAuthFile(t.Context(), importer, path); err == nil || importer.calls != 0 {
		t.Fatalf("err=%v calls=%d, want an error before importing", err, importer.calls)
	}
}
