package app

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/nativeagent/credential"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	credentialstore "yishan/apps/cli/internal/nativeagent/store"
	"yishan/apps/cli/internal/rpc"
)

func bootstrapForAgent(t *testing.T, agentHome, credentialImport string) *App {
	t.Helper()
	t.Setenv("PIG_HOME", filepath.Join(t.TempDir(), "pighome"))
	application, err := Bootstrap(Config{
		NodeID: "node-1", Database: openTestDB(t), EnvDir: t.TempDir(), DataDir: t.TempDir(),
		AgentHome: agentHome, AgentCredentialImport: credentialImport,
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	t.Cleanup(func() { _ = application.Close() })
	return application
}

func TestBootstrapLeavesTheAgentOffWithoutAHome(t *testing.T) {
	application := bootstrapForAgent(t, "", "")
	if application.svc.NativeAgent != nil {
		t.Fatal("the Yishan agent was composed without AgentHome")
	}
	_, err := application.transport.Router.Call(t.Context(), nil, nativeagentsvc.MethodAgentSessionCapabilities, nil)
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) ||
		rpcErr.Data != (nativeagentsvc.AgentSessionErrorData{Reason: nativeagentsvc.ReasonHostFailure}) {
		t.Fatalf("agentSession.* with the agent off: err = %v; want HOST_FAILURE", err)
	}
}

func TestBootstrapComposesTheAgentAndCopiesPiCredentials(t *testing.T) {
	authFile := filepath.Join(t.TempDir(), "auth.json")
	auth := `{"deepseek":{"type":"api_key","key":"sk-imported"},"openai-codex":{"type":"oauth","access":"a","refresh":"r"}}`
	if err := os.WriteFile(authFile, []byte(auth), 0o600); err != nil {
		t.Fatal(err)
	}
	agentHome := filepath.Join(t.TempDir(), "agent")
	application := bootstrapForAgent(t, agentHome, authFile)

	result, err := application.transport.Router.Call(
		t.Context(),
		nil,
		nativeagentsvc.MethodAgentSessionCapabilities,
		nil,
	)
	if err != nil || result.(nativeagentsvc.AgentSessionCapabilities).Protocol != nativeagentsvc.AgentSessionProtocol {
		t.Fatalf("capabilities = %v, %v", result, err)
	}
	result, err = application.transport.Router.Call(
		t.Context(),
		nil,
		nativeagentsvc.MethodAgentSessionListProviders,
		nil,
	)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(result)
	if !strings.Contains(string(raw), `{"provider":"deepseek","configured":true,"type":"api_key"}`) {
		t.Fatalf("deepseek was not imported: %s", raw)
	}
	if !strings.Contains(string(raw), `{"provider":"openai-codex","configured":true,"type":"oauth"`) {
		t.Fatalf("the subscription sign-in was not copied: %s", raw)
	}
	if after, _ := os.ReadFile(authFile); string(after) != auth {
		t.Fatal("the import modified pi's auth.json")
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
	if _, err := application.transport.Router.Call(
		t.Context(),
		nil,
		nativeagentsvc.MethodAgentSessionSaveAPIKey,
		params,
	); err != nil {
		t.Fatal(err)
	}

	stored, err := credentialstore.NewCredentials(database).LoadAll(t.Context())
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

func TestRunNotifierPublishesTheChatsStatusAsANotification(t *testing.T) {
	events := eventbus.NewHub()
	id, received := events.Subscribe()
	defer events.Unsubscribe(id)
	runNotifier{events: events}.RunChanged(
		nativeagentsvc.RunChange{WorkspaceID: "w1", SessionID: "s1", State: nativeagentsvc.RunWaiting},
	)
	event := <-received
	payload, ok := event.Payload.(map[string]any)
	if event.Topic != eventbus.TopicNotificationEvent || !ok {
		t.Fatalf("event = %+v", event)
	}
	status, _ := payload["observerStatus"].(map[string]string)
	if payload["agent"] != "ys" || payload["workspaceId"] != "w1" ||
		status["normalizedEventType"] != "wait_input" || status["sessionKey"] != "w1:s1:pane-s1" {
		t.Fatalf("payload = %+v", payload)
	}
}
