package app

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"yishan/apps/cli/internal/adapter/sqlite"
	"yishan/apps/cli/internal/agent/ys/credential"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/rpc"
)

func bootstrapForAgent(t *testing.T, agentHome, credentialImport string) *App {
	t.Helper()
	t.Setenv("PIG_HOME", filepath.Join(t.TempDir(), "pighome"))
	application, err := Bootstrap(Config{
		NodeID: "node-1", Database: openTestDB(t), EnvDir: t.TempDir(), DataDir: t.TempDir(),
		MemorySummarizer: memory.SummarizerConfig{}, AgentHome: agentHome, AgentCredentialImport: credentialImport,
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	t.Cleanup(func() { _ = application.Close() })
	return application
}

func TestBootstrapLeavesTheAgentOffWithoutAHome(t *testing.T) {
	application := bootstrapForAgent(t, "", "")
	if application.agentSessionSvc != nil {
		t.Fatal("the Yishan agent was composed without AgentHome")
	}
	if _, err := application.router.Call(t.Context(), nil, rpc.MethodAgentSessionCapabilities, nil); err == nil {
		t.Fatal("agentSession.* answered with the agent off")
	}
}

func TestBootstrapComposesTheAgentCopiesAPIKeysAndMovesSignIns(t *testing.T) {
	authFile := filepath.Join(t.TempDir(), "auth.json")
	auth := `{"deepseek":{"type":"api_key","key":"sk-imported"},"openai-codex":{"type":"oauth","access":"a","refresh":"r"}}`
	if err := os.WriteFile(authFile, []byte(auth), 0o600); err != nil {
		t.Fatal(err)
	}
	agentHome := filepath.Join(t.TempDir(), "agent")
	application := bootstrapForAgent(t, agentHome, authFile)

	result, err := application.router.Call(t.Context(), nil, rpc.MethodAgentSessionCapabilities, nil)
	if err != nil || result.(rpc.AgentSessionCapabilities).Protocol != rpc.AgentSessionProtocol {
		t.Fatalf("capabilities = %v, %v", result, err)
	}
	result, err = application.router.Call(t.Context(), nil, rpc.MethodAgentSessionListProviders, nil)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(result)
	if !strings.Contains(string(raw), `{"provider":"deepseek","configured":true,"type":"api_key"}`) {
		t.Fatalf("deepseek was not imported: %s", raw)
	}
	if !strings.Contains(string(raw), `{"provider":"openai-codex","configured":true,"type":"oauth"`) {
		t.Fatalf("the subscription sign-in was not moved: %s", raw)
	}
	// The API key stays with pi; the sign-in left pi's file.
	var after map[string]json.RawMessage
	content, _ := os.ReadFile(authFile)
	if err := json.Unmarshal(content, &after); err != nil {
		t.Fatal(err)
	}
	if _, kept := after["deepseek"]; !kept {
		t.Fatal("the API key was removed from auth.json")
	}
	if _, left := after["openai-codex"]; left {
		t.Fatal("the subscription sign-in is still in auth.json")
	}
}

func TestBootstrapEncryptsTheAgentCredentials(t *testing.T) {
	authFile := filepath.Join(t.TempDir(), "auth.json")
	if err := os.WriteFile(authFile, []byte(`{"deepseek":{"type":"api_key","key":"sk-imported"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	database, agentHome := openTestDB(t), filepath.Join(t.TempDir(), "agent")
	t.Setenv("PIG_HOME", filepath.Join(t.TempDir(), "pighome"))
	application, err := Bootstrap(Config{
		NodeID: "node-1", Database: database, EnvDir: t.TempDir(), DataDir: t.TempDir(),
		AgentHome: agentHome, AgentCredentialImport: authFile,
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	t.Cleanup(func() { _ = application.Close() })
	params := json.RawMessage(`{"provider":"openrouter","key":"sk-saved"}`)
	if _, err := application.router.Call(t.Context(), nil, rpc.MethodAgentSessionSaveAPIKey, params); err != nil {
		t.Fatal(err)
	}

	stored, err := sqlite.NewAgentCredentialStore(database).LoadAll(t.Context())
	if err != nil || len(stored) != 2 {
		t.Fatalf("stored = %d rows, %v", len(stored), err)
	}
	for providerID, value := range stored {
		if !credential.IsSealed(value) || strings.Contains(string(value), "sk-") {
			t.Errorf("%s is stored readable: %s", providerID, value)
		}
	}
	// Without the keyring (tests never use the user's) the key is a 0600 file.
	info, err := os.Stat(filepath.Join(agentHome, "credentials.key"))
	if err != nil || (runtime.GOOS != "windows" && info.Mode().Perm() != 0o600) {
		t.Fatalf("key file: %v, %v", info, err)
	}
}
