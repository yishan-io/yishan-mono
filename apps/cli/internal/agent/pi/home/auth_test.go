package home

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

func newPiAuthTestRouter(t *testing.T) *rpc.Router {
	t.Helper()
	return piAuthRouter(NewStore(t.TempDir(), WithAmbientDetector(func(string) string { return "" })))
}

func piAuthRouter(store *Store) *rpc.Router {
	router := rpc.NewRouter()
	store.RegisterProviderRPC(router)
	return router
}

func mustJSON(t *testing.T, value any) json.RawMessage {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("marshal test params: %v", err)
	}
	return raw
}

func assertRPCErrorCode(t *testing.T, err error, wantCode int) {
	t.Helper()
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) {
		t.Fatalf("error = %v, want *rpc.Error", err)
	}
	if rpcErr.Code != wantCode {
		t.Fatalf("RPC error code = %d (%s), want %d", rpcErr.Code, rpcErr.Message, wantCode)
	}
}

func TestPiProvider_RoundTrip(t *testing.T) {
	s := newPiAuthTestRouter(t)

	saveResult, err := s.Call(context.Background(), nil, rpc.MethodPiSaveProvider,
		mustJSON(t, map[string]any{"provider": "deepseek", "key": "sk-roundtrip"}))
	if err != nil {
		t.Fatalf("saveProvider: %v", err)
	}
	if !saveResult.(rpc.OKResult).OK {
		t.Fatalf("saveProvider result = %v, want ok", saveResult)
	}

	listResult, err := s.Call(context.Background(), nil, rpc.MethodPiListProviders, nil)
	if err != nil {
		t.Fatalf("listProviders: %v", err)
	}
	providers := listResult.(PiProviderListResult).Providers
	if len(providers) != 1 || providers[0].Provider != "deepseek" || providers[0].Type != "api_key" {
		t.Fatalf("listProviders = %+v, want one deepseek/api_key entry", providers)
	}

	removeResult, err := s.Call(context.Background(), nil, rpc.MethodPiRemoveProvider,
		mustJSON(t, map[string]any{"provider": "deepseek"}))
	if err != nil {
		t.Fatalf("removeProvider: %v", err)
	}
	if !removeResult.(rpc.OKResult).OK {
		t.Fatalf("removeProvider result = %v, want ok", removeResult)
	}

	listResult, err = s.Call(context.Background(), nil, rpc.MethodPiListProviders, nil)
	if err != nil {
		t.Fatalf("listProviders after remove: %v", err)
	}
	if providers := listResult.(PiProviderListResult).Providers; len(providers) != 0 {
		t.Fatalf("listProviders after remove = %+v, want empty", providers)
	}
}

func TestPiProvider_InvalidParams(t *testing.T) {
	s := newPiAuthTestRouter(t)

	cases := []struct {
		name string
		body any
	}{
		{name: "empty provider", body: map[string]any{"provider": "", "key": "sk-x"}},
		{name: "empty key and env", body: map[string]any{"provider": "deepseek", "key": " "}},
		{name: "non-allowlisted provider", body: map[string]any{"provider": "openai-codex", "key": "sk-x"}},
		{name: "malformed json", body: "not-an-object"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := s.Call(context.Background(), nil, rpc.MethodPiSaveProvider, mustJSON(t, tc.body))
			assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
		})
	}

	_, err := s.Call(
		context.Background(),
		nil,
		rpc.MethodPiRemoveProvider,
		mustJSON(t, map[string]any{"provider": "  "}),
	)
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestPiProvider_UnknownMethodStaysNotFound(t *testing.T) {
	s := newPiAuthTestRouter(t)
	_, err := s.Call(context.Background(), nil, "pi.unknownMethod", nil)
	assertRPCErrorCode(t, err, rpc.CodeMethodNotFound)
}

func TestPiProvider_CorruptAuthFileIsServerError(t *testing.T) {
	dir := t.TempDir()
	seedAuthFile(t, dir, "{ broken")
	s := piAuthRouter(NewStore(dir))
	_, err := s.Call(context.Background(), nil, rpc.MethodPiListProviders, nil)
	assertRPCErrorCode(t, err, rpc.CodeServerError)
}

func TestPiProvider_NilStoreIsServerError(t *testing.T) {
	s := piAuthRouter(nil)
	_, err := s.Call(context.Background(), nil, rpc.MethodPiListProviders, nil)
	assertRPCErrorCode(t, err, rpc.CodeServerError)
}
