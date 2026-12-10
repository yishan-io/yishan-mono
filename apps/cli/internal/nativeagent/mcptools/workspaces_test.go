package mcptools

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	eventbus "yishan/apps/cli/internal/events"
	workspacetool "yishan/apps/cli/internal/nativeagent/ext/workspace"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/daemonrpc"
)

// fakeWorkspaceDaemon answers the workspace methods; on workspace.create it
// pushes one progress step and the completion of workspace w-new.
type fakeWorkspaceDaemon struct {
	mu      sync.Mutex
	params  map[string]any
	handler func(string, json.RawMessage)
}

func (f *fakeWorkspaceDaemon) SetNotificationHandler(handler func(string, json.RawMessage)) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.handler = handler
}

func (f *fakeWorkspaceDaemon) Close() error { return nil }

func (f *fakeWorkspaceDaemon) push(topic string, payload any) {
	raw, _ := json.Marshal(map[string]any{"topic": topic, "payload": payload})
	f.handler(rpc.MethodFrontendEventsStream, raw)
}

func (f *fakeWorkspaceDaemon) CallContext(_ context.Context, method string, params any, out any) error {
	f.mu.Lock()
	f.params[method] = params
	f.mu.Unlock()
	var result any
	switch method {
	case rpc.MethodProjectListWithWkspaces:
		result = []map[string]any{{"workspaces": []workspace.Record{
			{ID: "w1", ProjectID: "p1", LocalPath: "/repo/w1"}, {ID: "w2", ProjectID: "p2"},
		}}}
	case rpc.MethodWorkspaceCreate:
		f.push(eventbus.TopicWorkspaceCreateProgress, workspace.CreateProgressEvent{
			WorkspaceID: "w-new", StepID: "worktree", Status: "completed",
		})
		f.push(eventbus.TopicWorkspaceCreateCompleted, map[string]any{
			"workspaceId": "w-new", "worktreePath": "/repo/fix", "taskRunStatus": "started",
		})
		result = map[string]any{"id": "w-new"}
	default:
		return nil
	}
	raw, _ := json.Marshal(result)
	return json.Unmarshal(raw, out)
}

func connectWorkspaceServer(
	t *testing.T, daemon *fakeWorkspaceDaemon, progress func(*mcp.ProgressNotificationClientRequest),
) *mcp.ClientSession {
	t.Helper()
	server := mcp.NewServer(&mcp.Implementation{Name: "yishan", Version: "test"}, nil)
	backend := workspacetool.RPCBackend{
		Caller: daemon,
		Dial:   func(context.Context) (workspacetool.EventConn, error) { return daemon, nil },
	}
	registerWorkspaces(server, backend, scope.Scope{ProjectID: "p1", WorkspaceID: "w1"})
	serverTransport, clientTransport := mcp.NewInMemoryTransports()
	if _, err := server.Connect(t.Context(), serverTransport, nil); err != nil {
		t.Fatal(err)
	}
	client := mcp.NewClient(&mcp.Implementation{Name: "client", Version: "test"}, &mcp.ClientOptions{
		ProgressNotificationHandler: func(_ context.Context, req *mcp.ProgressNotificationClientRequest) {
			progress(req)
		},
	})
	session, err := client.Connect(t.Context(), clientTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = session.Close() })
	return session
}

func TestMCPServesTheYishanAgentsWorkspaceTools(t *testing.T) {
	session := connectWorkspaceServer(t, &fakeWorkspaceDaemon{params: map[string]any{}}, nil)
	listed, err := session.ListTools(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, tool := range listed.Tools {
		names = append(names, tool.Name)
	}
	var want []string
	for _, definition := range workspacetool.Definitions() {
		want = append(want, definition.Name)
	}
	slices.Sort(want)
	if strings.Join(names, " ") != strings.Join(want, " ") {
		t.Fatalf("tools = %v, want %v", names, want)
	}
}

func TestMCPWorkspaceToolsDefaultToTheSessionsProjectAndWorkspace(t *testing.T) {
	session := connectWorkspaceServer(t, &fakeWorkspaceDaemon{params: map[string]any{}}, nil)
	listed := callJobTool(t, session, "workspace_list", nil)
	if !strings.Contains(listed, `"w1"`) || strings.Contains(listed, `"w2"`) {
		t.Fatalf("workspace_list = %s", listed)
	}
	found := callJobTool(t, session, "workspace_find", nil)
	if !strings.Contains(found, "/repo/w1") {
		t.Fatalf("workspace_find = %s", found)
	}
}

func TestMCPWorkspaceCreateWaitsAndSendsProgress(t *testing.T) {
	daemon := &fakeWorkspaceDaemon{params: map[string]any{}}
	// The client runs progress handlers on its own goroutine, while the
	// result retires the call directly, so CallTool can return before the
	// progress handler ran: collect messages on a channel and wait for them.
	messages := make(chan string, 8)
	session := connectWorkspaceServer(t, daemon, func(req *mcp.ProgressNotificationClientRequest) {
		messages <- req.Params.Message
	})
	params := &mcp.CallToolParams{Name: "workspace_create", Arguments: map[string]any{
		"branch": "fix", "taskRunPrompt": "Execute Task T-1", "taskRunAgent": "claude",
	}}
	params.SetProgressToken("create-1")
	result, err := session.CallTool(t.Context(), params)
	if err != nil || result.IsError {
		t.Fatalf("workspace_create = %+v, %v", result, err)
	}
	if text := result.Content[0].(*mcp.TextContent).Text; text != "Created workspace w-new at /repo/fix. "+
		"Task run: started." {
		t.Fatalf("text = %q", text)
	}
	command := daemon.params[rpc.MethodWorkspaceCreate].(daemonrpc.CreateRequest)
	if command.ProjectID != "p1" || command.TaskRun == nil || command.TaskRun.AgentKind != "claude" {
		t.Fatalf("command = %+v", command)
	}
	select {
	case message := <-messages:
		if message != "worktree: completed" {
			t.Fatalf("progress = %q", message)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("no progress notification received")
	}
}

func TestInstructionsDescribeTheWorkspaceToolsServed(t *testing.T) {
	instructions := Instructions(false)
	for _, want := range []string{"workspace_create", "taskRunPrompt", `taskRunAgent: "claude"`} {
		if !strings.Contains(instructions, want) {
			t.Errorf("instructions miss %q", want)
		}
	}
	if strings.Contains(instructions, "workspace_get") || strings.Contains(instructions, "targetBranch") {
		t.Error("instructions name a workspace tool or argument that is not served")
	}
}
