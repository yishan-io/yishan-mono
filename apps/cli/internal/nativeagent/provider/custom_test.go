package provider

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
)

// fakeGateway is an OpenAI-compatible server, such as LiteLLM: it lists
// models and streams a fixed chat completion, recording the request headers.
type fakeGateway struct {
	*httptest.Server
	mu      sync.Mutex
	headers []http.Header
}

func newFakeGateway(t *testing.T) *fakeGateway {
	t.Helper()
	gateway := &fakeGateway{}
	gateway.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gateway.mu.Lock()
		gateway.headers = append(gateway.headers, r.Header.Clone())
		gateway.mu.Unlock()
		if r.Header.Get("Authorization") == "Bearer wrong" {
			http.Error(w, `{"error":"invalid key"}`, http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/v1/models":
			fmt.Fprint(w, `{"object":"list","data":[{"id":"team/gpt-x"},{"id":"claude-gw"}]}`)
		case "/v1/chat/completions":
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(
				w,
				`data: {"id":"1","choices":[{"index":0,"delta":{"role":"assistant","content":"pong"}}]}`+"\n\n",
			)
			fmt.Fprint(w, `data: {"id":"1","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}`+"\n\n")
			fmt.Fprint(w, "data: [DONE]\n\n")
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(gateway.Close)
	return gateway
}

func (g *fakeGateway) lastHeader() http.Header {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.headers[len(g.headers)-1]
}

func newTestService(t *testing.T) (*Service, string) {
	t.Helper()
	dir := t.TempDir()
	service, err := New(t.Context(), Options{AgentDir: dir})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(service.Close)
	return service, dir
}

func gatewayEndpoint(gateway *fakeGateway) Endpoint {
	return Endpoint{Name: "Acme Gateway", BaseURL: gateway.URL + "/v1/", API: APIOpenAICompletions,
		Headers: map[string]string{"X-Team": "core"}, Models: []EndpointModel{{ID: "team/gpt-x", Name: "GPT X"}}}
}

func ask(t *testing.T, service *Service, providerID, modelID string) *ai.AssistantMessage {
	t.Helper()
	model := service.Runtime().GetModel(providerID, modelID)
	if model == nil {
		t.Fatalf("model %s/%s is not known", providerID, modelID)
	}
	request := ai.Context{Messages: []ai.Message{ai.UserMessage{Content: ai.UserText("ping")}}}
	return service.Runtime().CompleteSimple(t.Context(), model, request)
}

func TestSaveEndpoint_RunsModelsThroughTheEndpoint(t *testing.T) {
	gateway := newFakeGateway(t)
	service, _ := newTestService(t)

	saved, err := service.SaveEndpoint(t.Context(), gatewayEndpoint(gateway), "sk-team")
	if err != nil {
		t.Fatal(err)
	}
	if saved.ID != "acme-gateway" || saved.BaseURL != gateway.URL+"/v1" || !saved.HasKey {
		t.Fatalf("SaveEndpoint() = %+v", saved)
	}
	models, err := service.Models(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(
		models,
		func(m ModelInfo) bool { return m.Provider == "acme-gateway" && m.Name == "GPT X" },
	) {
		t.Fatalf("Models() lacks acme-gateway/team/gpt-x: %+v", models)
	}
	answer := ask(t, service, "acme-gateway", "team/gpt-x")
	if answer.StopReason != ai.StopReasonStop || len(answer.Content) != 1 {
		t.Fatalf("answer = %+v", answer)
	}
	header := gateway.lastHeader()
	if header.Get("Authorization") != "Bearer sk-team" || header.Get("X-Team") != "core" {
		t.Fatalf("request headers = %v", header)
	}
	providers, err := service.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(
		providers,
		func(p Provider) bool { return p.ID == "acme-gateway" && p.Custom && p.Configured },
	) {
		t.Fatalf("List() does not mark acme-gateway custom: %+v", providers)
	}
}

func TestSaveEndpoint_EditKeepsKeyAndSurvivesRestart(t *testing.T) {
	gateway := newFakeGateway(t)
	credentials := ai.NewInMemoryCredentialStore()
	dir := t.TempDir()
	service, err := New(t.Context(), Options{AgentDir: dir, Credentials: credentials})
	if err != nil {
		t.Fatal(err)
	}
	saved, err := service.SaveEndpoint(t.Context(), gatewayEndpoint(gateway), "sk-team")
	if err != nil {
		t.Fatal(err)
	}
	saved.Models = append(saved.Models, EndpointModel{ID: "claude-gw"})
	if _, err := service.SaveEndpoint(t.Context(), saved, ""); err != nil {
		t.Fatal(err)
	}
	service.Close()

	restarted, err := New(t.Context(), Options{AgentDir: dir, Credentials: credentials})
	if err != nil {
		t.Fatal(err)
	}
	defer restarted.Close()
	endpoints, err := restarted.Endpoints(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(endpoints) != 1 || len(endpoints[0].Models) != 2 || !endpoints[0].HasKey {
		t.Fatalf("Endpoints() after restart = %+v", endpoints)
	}
	ask(t, restarted, "acme-gateway", "claude-gw")
	if got := gateway.lastHeader().Get("Authorization"); got != "Bearer sk-team" {
		t.Fatalf("Authorization after an edit without a key = %q", got)
	}
	if data, _ := os.ReadFile(filepath.Join(dir, "models.json")); strings.Contains(string(data), "sk-team") {
		t.Fatal("models.json holds the API key")
	}
}

func TestSaveEndpoint_NewIDsDoNotCollide(t *testing.T) {
	gateway := newFakeGateway(t)
	service, _ := newTestService(t)
	endpoint := gatewayEndpoint(gateway)
	endpoint.Name = "OpenAI"
	first, err := service.SaveEndpoint(t.Context(), endpoint, "")
	if err != nil {
		t.Fatal(err)
	}
	second, err := service.SaveEndpoint(t.Context(), endpoint, "")
	if err != nil {
		t.Fatal(err)
	}
	if first.ID != "openai-2" || second.ID != "openai-3" {
		t.Fatalf("ids = %q, %q; want openai-2, openai-3 (openai is built in)", first.ID, second.ID)
	}
	if models, _ := service.Models(t.Context()); !slices.ContainsFunc(models, func(m ModelInfo) bool {
		return m.Provider == "openai-2"
	}) {
		t.Fatal("a keyless endpoint lists no models")
	}
}

func TestSaveEndpoint_UnknownIDIsNotFound(t *testing.T) {
	service, _ := newTestService(t)
	endpoint := validEndpoint()
	endpoint.ID = "missing"
	if _, err := service.SaveEndpoint(t.Context(), endpoint, ""); !errors.Is(err, ErrEndpointNotFound) {
		t.Fatalf("SaveEndpoint() = %v, want ErrEndpointNotFound", err)
	}
	if err := service.RemoveEndpoint(t.Context(), "anthropic"); !errors.Is(err, ErrEndpointNotFound) {
		t.Fatalf("RemoveEndpoint(built-in) = %v, want ErrEndpointNotFound", err)
	}
}

func TestRemoveEndpoint_DropsModelsAndKey(t *testing.T) {
	gateway := newFakeGateway(t)
	service, _ := newTestService(t)
	saved, err := service.SaveEndpoint(t.Context(), gatewayEndpoint(gateway), "sk-team")
	if err != nil {
		t.Fatal(err)
	}
	if err := service.RemoveEndpoint(t.Context(), saved.ID); err != nil {
		t.Fatal(err)
	}
	endpoints, err := service.Endpoints(t.Context())
	if err != nil || len(endpoints) != 0 {
		t.Fatalf("Endpoints() = %+v, %v", endpoints, err)
	}
	if service.Runtime().GetModel(saved.ID, "team/gpt-x") != nil {
		t.Fatal("the removed endpoint's model is still known")
	}
	if stored, _ := service.credentials.Read(t.Context(), saved.ID); stored != nil {
		t.Fatal("the removed endpoint's key is still stored")
	}
}

func TestProviderConfigError_PicksTheEndpointLines(t *testing.T) {
	diagnostic := "Provider \"a\": bad\nProvider \"acme\": \"baseUrl\" is required\nProvider \"acme-2\": other"
	if got := providerConfigError(diagnostic, "acme"); got != `Provider "acme": "baseUrl" is required` {
		t.Fatalf("providerConfigError() = %q", got)
	}
}
