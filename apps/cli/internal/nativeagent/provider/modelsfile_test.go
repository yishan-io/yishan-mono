package provider

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func notBuiltin(string) bool { return false }

func writeModelsFile(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "models.json")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func readJSON(t *testing.T, path string) map[string]any {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var out map[string]any
	if err := json.Unmarshal(data, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestModelsDocumentPut_WritesPiGProviderEntry(t *testing.T) {
	path := filepath.Join(t.TempDir(), "models.json")
	doc, err := loadModelsDocument(path)
	if err != nil {
		t.Fatal(err)
	}
	endpoint := Endpoint{ID: "acme", Name: "Acme", BaseURL: "https://llm.acme.test/v1", API: APIAnthropicMessages,
		Headers: map[string]string{"X-Team": "core"},
		Models: []EndpointModel{{ID: "big", Name: "Big", ContextWindow: 200000, MaxTokens: 8192, Reasoning: true,
			Images: true}, {ID: "small"}}}
	if err := doc.put(endpoint, true); err != nil {
		t.Fatal(err)
	}
	if err := doc.save(path); err != nil {
		t.Fatal(err)
	}
	want := map[string]any{"providers": map[string]any{"acme": map[string]any{
		"name": "Acme", "baseUrl": "https://llm.acme.test/v1", "api": "anthropic-messages",
		"headers": map[string]any{"X-Team": "core"},
		"models": []any{
			map[string]any{"id": "big", "name": "Big", "contextWindow": 200000.0, "maxTokens": 8192.0,
				"reasoning": true, "input": []any{"text", "image"}},
			map[string]any{"id": "small", "reasoning": false, "input": []any{"text"}},
		},
	}}}
	if got := readJSON(t, path); !reflect.DeepEqual(got, want) {
		t.Fatalf("models.json = %#v\nwant %#v", got, want)
	}
	reloaded, err := loadModelsDocument(path)
	if err != nil {
		t.Fatal(err)
	}
	endpoint.HasKey = false
	if got := reloaded.endpoints(notBuiltin); !reflect.DeepEqual(got, []Endpoint{endpoint}) {
		t.Fatalf("endpoints() = %#v\nwant %#v", got, []Endpoint{endpoint})
	}
}

func TestModelsDocumentPut_KeepsWhatYishanDoesNotManage(t *testing.T) {
	path := writeModelsFile(t, `{"note":"mine","providers":{
		"openrouter":{"compat":{"supportsStrictMode":false}},
		"acme":{"baseUrl":"https://old.test","api":"openai-completions","apiKey":"$ACME_KEY","insecure":true,
			"models":[{"id":"keep","compat":{"maxTokensField":"max_tokens"}},{"id":"drop"}]}}}`)
	doc, err := loadModelsDocument(path)
	if err != nil {
		t.Fatal(err)
	}
	endpoint := Endpoint{ID: "acme", Name: "Acme", BaseURL: "https://new.test", API: APIOpenAICompletions,
		Models: []EndpointModel{{ID: "keep"}}}
	if err := doc.put(endpoint, false); err != nil {
		t.Fatal(err)
	}
	if err := doc.save(path); err != nil {
		t.Fatal(err)
	}
	got := readJSON(t, path)
	providers := got["providers"].(map[string]any)
	acme := providers["acme"].(map[string]any)
	switch {
	case got["note"] != "mine":
		t.Errorf("top-level member lost: %v", got)
	case providers["openrouter"] == nil:
		t.Errorf("foreign provider lost: %v", providers)
	case acme["apiKey"] != "$ACME_KEY" || acme["insecure"] != true || acme["baseUrl"] != "https://new.test":
		t.Errorf("acme = %v", acme)
	case len(acme["models"].([]any)) != 1 || acme["models"].([]any)[0].(map[string]any)["compat"] == nil:
		t.Errorf("models = %v, want keep with its compat", acme["models"])
	}

	if err := doc.put(endpoint, true); err != nil {
		t.Fatal(err)
	}
	if _, ok := mustProvider(t, doc, "acme")["apiKey"]; ok {
		t.Error("put(dropAPIKey) kept the apiKey written in the file")
	}
}

func mustProvider(t *testing.T, doc *modelsDocument, id string) map[string]any {
	t.Helper()
	var entry map[string]any
	if err := json.Unmarshal(doc.providers[id], &entry); err != nil {
		t.Fatal(err)
	}
	return entry
}

func TestModelsDocumentEndpoints_SkipsOverridesAndBuiltins(t *testing.T) {
	path := writeModelsFile(t, `{"providers":{
		"anthropic":{"baseUrl":"https://proxy.test","api":"anthropic-messages","models":[{"id":"x"}]},
		"no-url":{"api":"openai-completions","models":[{"id":"x"}]},
		"local":{"baseUrl":"http://localhost:4000","api":"openai-completions","apiKey":"k","models":[{"id":"x"}]}}}`)
	doc, err := loadModelsDocument(path)
	if err != nil {
		t.Fatal(err)
	}
	got := doc.endpoints(isBuiltinProvider)
	if len(got) != 1 || got[0].ID != "local" || got[0].Name != "local" || !got[0].HasKey {
		t.Fatalf("endpoints() = %+v, want only local, with its file key", got)
	}
}

func TestLoadModelsDocument_RefusesUnparsableFile(t *testing.T) {
	path := writeModelsFile(t, `{"providers": // a comment`)
	_, err := loadModelsDocument(path)
	var fileErr *ModelsFileError
	if !errors.As(err, &fileErr) || fileErr.Path != path {
		t.Fatalf("loadModelsDocument() = %v, want a ModelsFileError", err)
	}
}
