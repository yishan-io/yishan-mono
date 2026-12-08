package service

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestEndpointMethods_SaveListDiscoverRemove(t *testing.T) {
	var authorization string
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authorization = r.Header.Get("Authorization")
		_, _ = w.Write([]byte(`{"data":[{"id":"team/gpt-x"}]}`))
	}))
	defer gateway.Close()
	f := newFixture(t)

	saved, err := f.service.SaveEndpoint(t.Context(), AgentSessionSaveEndpointParams{
		Endpoint: AgentEndpointInput{Name: "  Acme GW ", BaseURL: " " + gateway.URL + "/v1 ", API: "openai-completions",
			Headers: map[string]string{" X-Team ": " core ", " ": "dropped"},
			Models:  []AgentEndpointModel{{ID: " team/gpt-x "}}},
		APIKey: " sk-team ",
	})
	if err != nil {
		t.Fatal(err)
	}
	if saved.ID != "acme-gw" || saved.Name != "Acme GW" || saved.Headers["X-Team"] != "core" ||
		len(saved.Headers) != 1 || saved.Models[0].ID != "team/gpt-x" || !saved.HasKey {
		t.Fatalf("SaveEndpoint() = %+v", saved)
	}
	listed, err := f.service.ListEndpoints(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(listed)
	if len(listed.Endpoints) != 1 || strings.Contains(string(raw), "sk-team") {
		t.Fatalf("ListEndpoints() = %s", raw)
	}
	discovered, err := f.service.DiscoverEndpointModels(t.Context(), AgentSessionDiscoverEndpointModelsParams{
		ID: saved.ID, BaseURL: saved.BaseURL, API: saved.API})
	if err != nil || len(discovered.Models) != 1 || authorization != "Bearer sk-team" {
		t.Fatalf("DiscoverEndpointModels() = %+v, %v (Authorization %q)", discovered, err, authorization)
	}
	providers, err := f.service.ListProviders(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(
		providers.Providers,
		func(p AgentProviderInfo) bool { return p.Provider == "acme-gw" && p.Custom },
	) {
		t.Fatalf("ListProviders() does not mark acme-gw custom: %+v", providers.Providers)
	}
	if _, err := f.service.RemoveEndpoint(t.Context(), AgentSessionRemoveEndpointParams{ID: saved.ID}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.service.RemoveEndpoint(t.Context(), AgentSessionRemoveEndpointParams{ID: saved.ID}); reasonOf(
		t, err) != ReasonProviderNotConfigured {
		t.Fatalf("RemoveEndpoint(removed) = %v", err)
	}
}

func TestSaveEndpoint_InvalidInputIsInvalidParams(t *testing.T) {
	f := newFixture(t)
	_, err := f.service.SaveEndpoint(t.Context(), AgentSessionSaveEndpointParams{
		Endpoint: AgentEndpointInput{Name: "Acme", BaseURL: "llm.acme.test", API: "openai-completions",
			Models: []AgentEndpointModel{{ID: "x"}}}})
	if reasonOf(t, err) != ReasonInvalidParams || !strings.Contains(err.Error(), "baseUrl") {
		t.Fatalf("SaveEndpoint(bad URL) = %v", err)
	}
}
