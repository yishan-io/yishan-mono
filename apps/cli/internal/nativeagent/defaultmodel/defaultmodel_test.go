package defaultmodel

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/preferences"
)

// memoryStore is an in-memory preferences.Store.
type memoryStore map[string]json.RawMessage

func (m memoryStore) Get(_ context.Context, scope, key string) (preferences.Preference, error) {
	value, ok := m[scope+"/"+key]
	return preferences.Preference{Found: ok, Value: value}, nil
}

func (m memoryStore) Set(
	_ context.Context, scope, key string, value json.RawMessage, _ bool,
) (preferences.Preference, error) {
	m[scope+"/"+key] = value
	return preferences.Preference{Found: true, Value: value}, nil
}

func TestSetStoresTheDefaultModelForLoad(t *testing.T) {
	store := memoryStore{}
	service := NewService(store)
	set, err := service.set(t.Context(), DefaultModel{Provider: " openai-codex ", ModelID: "org/gpt-6.1-terra"})
	if err != nil {
		t.Fatal(err)
	}
	want := DefaultModel{Provider: "openai-codex", ModelID: "org/gpt-6.1-terra"}
	if set != want || Load(t.Context(), store) != want {
		t.Fatalf("set %+v, loaded %+v, want %+v", set, Load(t.Context(), store), want)
	}
	if _, err := service.set(t.Context(), DefaultModel{}); err != nil || Load(t.Context(), store) != (DefaultModel{}) {
		t.Fatalf("clearing: %v, loaded %+v", err, Load(t.Context(), store))
	}
}

func TestSetRejectsHalfAModel(t *testing.T) {
	if _, err := NewService(memoryStore{}).set(t.Context(), DefaultModel{Provider: "openai-codex"}); err == nil {
		t.Fatal("a provider without a model id was stored")
	}
}

func TestLoadTreatsMissingOrUnreadableValuesAsNone(t *testing.T) {
	if got := Load(t.Context(), nil); got != (DefaultModel{}) {
		t.Fatalf("nil store: %+v", got)
	}
	store := memoryStore{preferenceScope + "/" + preferenceKey: json.RawMessage(`"not an object"`)}
	if got := Load(t.Context(), store); got != (DefaultModel{}) {
		t.Fatalf("unreadable value: %+v", got)
	}
}

func TestLoadFallsBackToTheDesktopsFormerSetting(t *testing.T) {
	store := memoryStore{legacyScope + "/" + legacyKey: json.RawMessage(
		`{"width":"fixed","defaultModel":{"provider":"openai-codex","modelId":"gpt-6.1-terra"}}`)}
	want := DefaultModel{Provider: "openai-codex", ModelID: "gpt-6.1-terra"}
	if got := Load(t.Context(), store); got != want {
		t.Fatalf("legacy default: %+v, want %+v", got, want)
	}
	service := NewService(store)
	if _, err := service.set(t.Context(), DefaultModel{}); err != nil {
		t.Fatal(err)
	}
	if got := Load(t.Context(), store); got != (DefaultModel{}) {
		t.Fatalf("a cleared default fell back to the former one: %+v", got)
	}
}
