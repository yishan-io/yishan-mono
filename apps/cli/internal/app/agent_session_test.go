package app

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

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

func TestBootstrapComposesTheAgentAndImportsAPIKeys(t *testing.T) {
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
	if strings.Contains(string(raw), `"openai-codex","configured":true,"type":"oauth"`) {
		t.Fatal("an OAuth credential was imported")
	}
	if after, _ := os.ReadFile(authFile); string(after) != auth {
		t.Fatal("the import modified auth.json")
	}
}
