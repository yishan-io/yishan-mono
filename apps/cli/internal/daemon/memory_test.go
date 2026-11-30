package daemon

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/memory"
	nodesystem "yishan/apps/cli/internal/node/system"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/rpc"
)

func newMemoryConfigRouter(t *testing.T, settingsPath string) (*memory.Service, *rpc.Router) {
	t.Helper()
	mem, err := memory.NewService(filepath.Join(t.TempDir(), "memory.db"), memory.SummarizerConfig{
		DisableProjectMemory: true, DisablePersona: true, Model: "before",
	}, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = mem.Close() })
	service := nodesystem.NewService(nodesystem.Deps{Memory: mem, SettingsPath: settingsPath})
	router := rpc.NewRouter()
	service.Register(router)
	return mem, router
}

func TestMemoryConfigRPC_PreservesFullResponse(t *testing.T) {
	_, router := newMemoryConfigRouter(t, "")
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
	if len(fields) != 6 || fields["agentKind"] != "pi" || fields["enabled"] != false ||
		fields["disableProjectMemory"] != true || fields["disablePersona"] != true ||
		fields["personaEnabled"] != false || fields["model"] != "before" {
		t.Fatalf("configuration wire fields = %#v", fields)
	}
}

func TestMemoryConfigRPC_PersistsEditableFieldsOnly(t *testing.T) {
	settingsPath := filepath.Join(t.TempDir(), "settings.yaml")
	mem, router := newMemoryConfigRouter(t, settingsPath)
	response, err := router.Call(context.Background(), nil, rpc.MethodMemoryUpdateConfig,
		json.RawMessage(`{"enabled":true,"model":"after"}`))
	if err != nil || response != (rpc.OKResult{OK: true}) {
		t.Fatalf("update response = %#v, %v", response, err)
	}
	cfg := mem.GetConfig()
	if !cfg.Enabled || cfg.Model != "after" || !cfg.DisableProjectMemory || !cfg.DisablePersona {
		t.Fatalf("updated configuration = %+v", cfg)
	}
	settings, err := config.LoadSettings(settingsPath)
	if err != nil {
		t.Fatal(err)
	}
	if !settings.Memory.SummarizerEnabled || settings.Memory.SummarizerModel != "after" {
		t.Fatalf("persisted configuration = %+v", settings.Memory)
	}
}

func TestMemoryConfigRPC_PersistenceFailureDoesNotChangeRuntime(t *testing.T) {
	mem, router := newMemoryConfigRouter(t, t.TempDir())
	before := mem.GetConfig()
	_, err := router.Call(context.Background(), nil, rpc.MethodMemoryUpdateConfig,
		json.RawMessage(`{"enabled":true,"model":"after"}`))
	if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeServerError {
		t.Fatalf("persistence failure = %v", err)
	}
	if mem.GetConfig() != before {
		t.Fatal("failed persistence changed the runtime configuration")
	}
}

func TestInitMemory_NewPathOnly(t *testing.T) {
	root := t.TempDir()
	oldPath := filepath.Join(root, "memory.db")
	newPath := filepath.Join(root, "memory", "memory.db")

	_ = initMemoryService(root, memory.SummarizerConfig{}, "")

	if _, err := os.Stat(oldPath); !os.IsNotExist(err) {
		t.Fatal("expected old memory.db to not exist")
	}
	if _, err := os.Stat(newPath); err != nil {
		t.Fatalf("expected new memory/memory.db to exist: %v", err)
	}
}
