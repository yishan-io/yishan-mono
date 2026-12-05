package app

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/nativeagent/credential"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	credentialstore "yishan/apps/cli/internal/nativeagent/store"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/tokenusage"
	tokenusagestore "yishan/apps/cli/internal/tokenusage/store"
	"yishan/apps/cli/internal/workspace"
)

func bootstrapForAgent(t *testing.T, agentHome, credentialImport string) *App {
	t.Helper()
	t.Setenv("PIG_HOME", filepath.Join(t.TempDir(), "pighome"))
	application, err := Bootstrap(Config{
		NodeID: "node-1", Database: openTestDB(t), CacheDir: t.TempDir(), DataDir: t.TempDir(),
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

func TestBootstrapSaysWhyTheAgentIsOff(t *testing.T) {
	agentHome := filepath.Join(t.TempDir(), "agent")
	if err := os.MkdirAll(agentHome, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(agentHome, "credentials.key"), []byte("junk"), 0o600); err != nil {
		t.Fatal(err)
	}
	application := bootstrapForAgent(t, agentHome, "")
	if application.svc.NativeAgent != nil {
		t.Fatal("the Yishan agent started with a malformed credential key")
	}
	_, err := application.transport.Router.Call(t.Context(), nil, nativeagentsvc.MethodAgentSessionCapabilities, nil)
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) || !strings.Contains(rpcErr.Message, "credential key is malformed") ||
		rpcErr.Data != (nativeagentsvc.AgentSessionErrorData{Reason: nativeagentsvc.ReasonHostFailure}) {
		t.Fatalf("agentSession.* with the agent off: err = %v; want HOST_FAILURE with the reason", err)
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
		NodeID: "node-1", Database: database, CacheDir: t.TempDir(), DataDir: t.TempDir(),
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

type oneWorkspace struct{ ws workspace.Workspace }

func (o oneWorkspace) GetWorkspace(id string) (workspace.Workspace, error) {
	if id != o.ws.ID {
		return workspace.Workspace{}, errors.New("workspace not found")
	}
	return o.ws, nil
}

func TestMessageUsageRecorderAttributesTheAnswerToItsWorkspaceAndHour(t *testing.T) {
	cost := 0.0123
	recorder := messageUsageRecorder{
		workspaces: oneWorkspace{workspace.Workspace{ID: "w1", Path: "/repo", ProjectID: "p1", OrgID: "o1"}},
	}
	at := time.Date(2026, 12, 4, 15, 42, 0, 0, time.UTC)
	row := recorder.hourlyRow(nativeagentsvc.MessageUse{
		WorkspaceID: "w1",
		SessionID:   "s1",
		EntryID:     "e1",
		At:          at,
		Model:       "flash",
		ToolCalls:   2,
		StartsTurn:  true,
		Usage: nativeagentsvc.Usage{
			Input:       10,
			Output:      5,
			CacheRead:   100,
			CacheWrite:  1,
			TotalTokens: 116,
			CostUSD:     &cost,
		},
	}, at)
	if row.ProjectID != "p1" || row.WorkspacePath != "/repo" || row.OrganizationID != "o1" || row.AgentKind != "ys" ||
		row.BucketStartHourUTC != time.Date(2026, 12, 4, 15, 0, 0, 0, time.UTC).UnixMilli() ||
		row.InputTokens != 111 || row.CachedInputTokens != 100 || row.TotalTokens != 116 ||
		row.TotalCostMicrosUSD != 12300 || row.CostSource != tokenusage.CostSourceDirect ||
		row.TurnCount != 1 || row.ToolCallCount != 2 || row.AttributionConfidence != tokenusage.AttributionExact {
		t.Fatalf("row = %+v", row)
	}
}

func TestUsageBatcherWritesWhenARunEndsAndWhenItStops(t *testing.T) {
	database := openTestDB(t)
	usage := tokenusagestore.NewUsage(database)
	batcher := newUsageBatcher(usage, oneWorkspace{workspace.Workspace{ID: "w1", ProjectID: "p1"}})
	activity := agentActivity{runNotifier: runNotifier{events: eventbus.NewHub()}, usage: batcher}
	ctx, cancel := context.WithCancel(t.Context())
	go batcher.run(ctx)
	answer := func(entryID string) nativeagentsvc.MessageUse {
		return nativeagentsvc.MessageUse{
			WorkspaceID: "w1", SessionID: "s1", EntryID: entryID, At: time.Now(), Model: "flash",
			Usage: nativeagentsvc.Usage{Input: 10, Output: 5, TotalTokens: 15},
		}
	}
	totalTokens := func() int64 {
		var total int64
		if err := database.QueryRow(`SELECT COALESCE(SUM(total_tokens), 0) FROM token_usage_hourly`).
			Scan(&total); err != nil {
			t.Fatal(err)
		}
		return total
	}

	activity.MessageUsed(answer("e1"))
	activity.MessageUsed(answer("e2"))
	if total := totalTokens(); total != 0 {
		t.Fatalf("written before the run ended: %d tokens", total)
	}
	activity.RunChanged(nativeagentsvc.RunChange{WorkspaceID: "w1", SessionID: "s1", State: nativeagentsvc.RunFinished})
	deadline := time.Now().Add(5 * time.Second)
	for totalTokens() != 30 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if total := totalTokens(); total != 30 {
		t.Fatalf("after the run: %d tokens, want 30", total)
	}

	activity.MessageUsed(answer("e3"))
	cancel()
	<-batcher.stopped
	if total := totalTokens(); total != 45 {
		t.Fatalf("after stopping: %d tokens, want 45", total)
	}
}

func TestWaitForCreatedReadsTheWorkspacesCompletionOrFailure(t *testing.T) {
	events := make(chan eventbus.Event, 4)
	events <- eventbus.Event{Topic: eventbus.TopicWorkspaceCreateProgress}
	other := map[string]any{"workspaceId": "other"}
	events <- eventbus.Event{Topic: eventbus.TopicWorkspaceCreateCompleted, Payload: other}
	events <- eventbus.Event{Topic: eventbus.TopicWorkspaceCreateCompleted, Payload: map[string]any{
		"workspaceId": "w1", "worktreePath": "/repo/w1", "taskRunStatus": "started", "taskRunSessionId": "s1",
	}}
	created, err := waitForCreated(t.Context(), events, "w1")
	if err != nil || created.LocalPath != "/repo/w1" || created.TaskRunSessionID != "s1" {
		t.Fatalf("created = %+v, %v", created, err)
	}
	events <- eventbus.Event{
		Topic:   eventbus.TopicWorkspaceCreateFailed,
		Payload: workspace.FailedEvent{WorkspaceID: "w2", Message: "no git"},
	}
	if _, err := waitForCreated(t.Context(), events, "w2"); err == nil || !strings.Contains(err.Error(), "no git") {
		t.Fatalf("failed create: %v", err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := waitForCreated(ctx, events, "w3"); err == nil {
		t.Fatal("waited past the context")
	}
}
