package mcptools

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

// fakeTaskDaemon answers localTask.list with one task and records the params.
type fakeTaskDaemon struct{ listed localtask.ListParams }

func (f *fakeTaskDaemon) CallContext(_ context.Context, method string, params any, out any) error {
	if method != rpc.MethodLocalTaskList {
		return nil
	}
	f.listed = params.(localtask.ListParams)
	project := "p1"
	raw, _ := json.Marshal([]localtask.Task{{ID: "t1", ProjectID: &project, Title: "Fix the login"}})
	return json.Unmarshal(raw, out)
}

func connectTaskServer(t *testing.T, daemon *fakeTaskDaemon) (*mcp.ClientSession, *mcp.InitializeResult) {
	t.Helper()
	server := mcp.NewServer(
		&mcp.Implementation{Name: "yishan", Version: "test"},
		&mcp.ServerOptions{Instructions: Instructions(false)},
	)
	RegisterTasks(server, daemon, "p1")
	serverTransport, clientTransport := mcp.NewInMemoryTransports()
	if _, err := server.Connect(t.Context(), serverTransport, nil); err != nil {
		t.Fatal(err)
	}
	client := mcp.NewClient(&mcp.Implementation{Name: "client", Version: "test"}, nil)
	session, err := client.Connect(t.Context(), clientTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = session.Close() })
	return session, session.InitializeResult()
}

func TestMCPServesTheTaskToolsAndTheirGuide(t *testing.T) {
	daemon := &fakeTaskDaemon{}
	session, initialized := connectTaskServer(t, daemon)
	for _, want := range []string{"task_finish", "Delegating a Task"} {
		if !strings.Contains(initialized.Instructions, want) {
			t.Errorf("instructions miss %q", want)
		}
	}
	tools, err := session.ListTools(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, tool := range tools.Tools {
		names = append(names, tool.Name)
	}
	if !strings.Contains(strings.Join(names, " "), "task_start") || len(names) != 10 {
		t.Fatalf("tools = %v", names)
	}

	result, err := session.CallTool(t.Context(), &mcp.CallToolParams{Name: "task_list"})
	if err != nil || result.IsError {
		t.Fatalf("task_list = %+v, %v", result, err)
	}
	if text := result.Content[0].(*mcp.TextContent).Text; !strings.Contains(text, "Fix the login") {
		t.Fatalf("task_list text = %q", text)
	}
	if daemon.listed.ProjectID == nil || *daemon.listed.ProjectID != "p1" {
		t.Fatalf("listed outside the project: %+v", daemon.listed)
	}

	invalid, err := session.CallTool(t.Context(), &mcp.CallToolParams{Name: "task_read", Arguments: map[string]any{}})
	if err == nil && !invalid.IsError {
		t.Fatal("task_read without an id succeeded")
	}
}
