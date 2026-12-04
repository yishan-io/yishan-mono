package memory

import (
	"context"
	"database/sql"
	"encoding/json"
	"path/filepath"
	"testing"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/preferences"
	preferencestore "yishan/apps/cli/internal/preferences/store"
	"yishan/apps/cli/internal/rpc"
)

func newMemoryConfigRouter(t *testing.T, store preferences.Store) (*Service, *rpc.Router) {
	t.Helper()
	mem, err := NewService(Deps{
		DBPath: filepath.Join(t.TempDir(), "memory.db"), Config: Config{Model: "before"}, Preferences: store,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = mem.Close() })
	router := rpc.NewRouter()
	mem.Register(router)
	return mem, router
}

func openPreferenceDB(t *testing.T) *sql.DB {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return database
}

func TestRegisterConfigRPC_PreservesFullResponse(t *testing.T) {
	_, router := newMemoryConfigRouter(t, nil)
	response, err := router.Call(context.Background(), nil, rpc.MethodMemoryGetConfig, nil)
	if err != nil {
		t.Fatal(err)
	}
	wire, err := json.Marshal(response)
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]any
	if err := json.Unmarshal(wire, &fields); err != nil {
		t.Fatal(err)
	}
	if len(fields) != 2 || fields["enabled"] != false || fields["model"] != "before" {
		t.Fatalf("configuration wire fields = %#v", fields)
	}
}

func TestRegisterConfigRPC_PersistsToPreferencesAndLoadsBack(t *testing.T) {
	store := preferencestore.NewPreferences(openPreferenceDB(t))
	if cfg := LoadConfig(context.Background(), store); cfg != (Config{}) {
		t.Fatalf("default configuration = %+v, want zero", cfg)
	}
	mem, router := newMemoryConfigRouter(t, store)
	response, err := router.Call(context.Background(), nil, rpc.MethodMemoryUpdateConfig,
		json.RawMessage(`{"enabled":true,"model":"after"}`))
	if err != nil || response != (rpc.OKResult{OK: true}) {
		t.Fatalf("update response = %#v, %v", response, err)
	}
	want := Config{Enabled: true, Model: "after"}
	if cfg := mem.Config(); cfg != want {
		t.Fatalf("updated configuration = %+v", cfg)
	}
	if cfg := LoadConfig(context.Background(), store); cfg != want {
		t.Fatalf("persisted configuration = %+v, want %+v", cfg, want)
	}
}

func TestRegisterConfigRPC_PersistenceFailureDoesNotChangeRuntime(t *testing.T) {
	database := openPreferenceDB(t)
	mem, router := newMemoryConfigRouter(t, preferencestore.NewPreferences(database))
	_ = database.Close()
	before := mem.Config()
	_, err := router.Call(context.Background(), nil, rpc.MethodMemoryUpdateConfig,
		json.RawMessage(`{"enabled":true,"model":"after"}`))
	if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeServerError {
		t.Fatalf("persistence failure = %v", err)
	}
	if mem.Config() != before {
		t.Fatal("failed persistence changed the runtime configuration")
	}
}

func TestRegisterConfigRPC_MissingServiceReportsUnavailable(t *testing.T) {
	router := rpc.NewRouter()
	(*Service)(nil).Register(router)
	for _, test := range []struct {
		method string
		params json.RawMessage
	}{
		{rpc.MethodMemoryGetConfig, nil},
		{rpc.MethodMemoryUpdateConfig, json.RawMessage(`{"enabled":true,"model":"test"}`)},
		{rpc.MethodMemoryList, json.RawMessage(`{"scope":"user"}`)},
		{rpc.MethodMemorySave, json.RawMessage(`{"scope":"user","type":"decision","title":"t","body":"b"}`)},
		{rpc.MethodMemorySearch, json.RawMessage(`{"query":"x"}`)},
		{rpc.MethodMemoryRender, json.RawMessage(`{}`)},
		{rpc.MethodMemoryUndo, json.RawMessage(`{"batchId":"b"}`)},
		{rpc.MethodMemoryReconcile, nil},
	} {
		_, err := router.Call(context.Background(), nil, test.method, test.params)
		if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeServerError ||
			mapped.Message != "memory service not available" {
			t.Fatalf("%s missing service: %v", test.method, err)
		}
	}
}
