package provider

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
)

func TestDiscoverModels_ListsOpenAICompatibleModels(t *testing.T) {
	gateway := newFakeGateway(t)
	service, _ := newTestService(t)
	models, err := service.DiscoverModels(t.Context(), DiscoverRequest{BaseURL: gateway.URL + "/v1",
		API: APIOpenAICompletions, APIKey: "sk-team", Headers: map[string]string{"X-Team": "core"}})
	if err != nil {
		t.Fatal(err)
	}
	if want := []EndpointModel{{ID: "claude-gw"}, {ID: "team/gpt-x"}}; !reflect.DeepEqual(models, want) {
		t.Fatalf("DiscoverModels() = %+v, want %+v", models, want)
	}
	if header := gateway.lastHeader(); header.Get("Authorization") != "Bearer sk-team" ||
		header.Get("X-Team") != "core" {
		t.Fatalf("headers = %v", header)
	}
}

func TestDiscoverModels_UsesTheStoredKey(t *testing.T) {
	gateway := newFakeGateway(t)
	service, _ := newTestService(t)
	saved, err := service.SaveEndpoint(t.Context(), gatewayEndpoint(gateway), "sk-stored")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.DiscoverModels(t.Context(), DiscoverRequest{ID: saved.ID, BaseURL: saved.BaseURL,
		API: saved.API}); err != nil {
		t.Fatal(err)
	}
	if got := gateway.lastHeader().Get("Authorization"); got != "Bearer sk-stored" {
		t.Fatalf("Authorization = %q", got)
	}
}

func TestDiscoverModels_AnthropicListing(t *testing.T) {
	var path, key, version string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path, key, version = r.URL.Path, r.Header.Get("x-api-key"), r.Header.Get("anthropic-version")
		fmt.Fprint(w, `{"data":[{"id":"claude-x","display_name":"Claude X"}]}`)
	}))
	defer server.Close()
	service, _ := newTestService(t)
	models, err := service.DiscoverModels(t.Context(), DiscoverRequest{BaseURL: server.URL, API: APIAnthropicMessages,
		APIKey: "sk-ant"})
	if err != nil {
		t.Fatal(err)
	}
	if path != "/v1/models" || key != "sk-ant" || version == "" {
		t.Fatalf("request path=%q key=%q version=%q", path, key, version)
	}
	if want := []EndpointModel{{ID: "claude-x", Name: "Claude X"}}; !reflect.DeepEqual(models, want) {
		t.Fatalf("DiscoverModels() = %+v", models)
	}
}

func TestDiscoverModels_ReportsFailures(t *testing.T) {
	gateway := newFakeGateway(t)
	unreachable := httptest.NewServer(http.NotFoundHandler())
	unreachable.Close()
	service, _ := newTestService(t)
	cases := []struct {
		name   string
		req    DiscoverRequest
		status int
	}{
		{
			"rejected key",
			DiscoverRequest{BaseURL: gateway.URL + "/v1", API: APIOpenAICompletions, APIKey: "wrong"},
			401,
		},
		{"wrong path", DiscoverRequest{BaseURL: gateway.URL + "/api", API: APIOpenAICompletions}, 404},
		{"unreachable", DiscoverRequest{BaseURL: unreachable.URL, API: APIOpenAICompletions}, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := service.DiscoverModels(t.Context(), tc.req)
			var requestErr *EndpointRequestError
			if !errors.As(err, &requestErr) || requestErr.Status != tc.status {
				t.Fatalf("DiscoverModels() = %v, want an EndpointRequestError with status %d", err, tc.status)
			}
		})
	}
	_, err := service.DiscoverModels(t.Context(), DiscoverRequest{BaseURL: "not a url", API: APIOpenAICompletions})
	var invalid *InvalidEndpointError
	if !errors.As(err, &invalid) || invalid.Field != "baseUrl" {
		t.Fatalf("DiscoverModels(bad URL) = %v", err)
	}
}
