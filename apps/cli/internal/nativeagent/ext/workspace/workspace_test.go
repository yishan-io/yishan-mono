package workspace

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/workspace"
)

type fakeBackend struct {
	records []workspace.Record
	listOrg string
	created CreateRequest
	closed  string
}

func (f *fakeBackend) List(_ context.Context, organizationID string) ([]workspace.Record, error) {
	f.listOrg = organizationID
	return f.records, nil
}

func (f *fakeBackend) Create(_ context.Context, req CreateRequest) (Created, error) {
	f.created = req
	return Created{WorkspaceID: "w-new", LocalPath: "/repo/new", TaskRunStatus: "started", TaskRunSessionID: "s9"}, nil
}

func (f *fakeBackend) Close(_ context.Context, workspaceID string) (Closed, error) {
	f.closed = workspaceID
	return Closed{ID: workspaceID, Status: "closed"}, nil
}

var sessionScope = scope.Scope{WorkspaceID: "w1", ProjectID: "p1", OrganizationID: "o1"}

func run(t *testing.T, backend Backend, name, input string) (extension.AgentToolResult, error) {
	t.Helper()
	for _, definition := range (tools{backend: backend, scope: sessionScope}).definitions() {
		if definition.Name == name {
			return definition.Execute(t.Context(), "call-1", json.RawMessage(input), nil)
		}
	}
	t.Fatalf("no tool %s", name)
	return extension.AgentToolResult{}, nil
}

func text(result extension.AgentToolResult) string { return result.Content[0].(ai.TextContent).Text }

func TestToolsAreThoseOfPiWorkspaceWithValidSchemas(t *testing.T) {
	var names []string
	for _, definition := range (tools{}).definitions() {
		names = append(names, definition.Name)
		var schema map[string]any
		if err := json.Unmarshal(definition.Parameters, &schema); err != nil || schema["type"] != "object" {
			t.Fatalf("%s schema: %v", definition.Name, err)
		}
	}
	if got := strings.Join(names, " "); got != "workspace_list workspace_find workspace_create workspace_close" {
		t.Fatalf("tools = %s", got)
	}
}

func TestListAndFindDefaultToTheSessionsProject(t *testing.T) {
	backend := &fakeBackend{records: []workspace.Record{
		{ID: "w1", ProjectID: "p1", LocalPath: "/repo/w1"}, {ID: "w2", ProjectID: "p2"},
	}}
	listed, err := run(t, backend, "workspace_list", `{}`)
	if err != nil || backend.listOrg != "o1" || !strings.Contains(text(listed), `"w1"`) ||
		strings.Contains(text(listed), `"w2"`) {
		t.Fatalf("list = %q, %v, org %q", text(listed), err, backend.listOrg)
	}
	found, err := run(t, backend, "workspace_find", `{}`)
	details, _ := found.Details.(map[string]any)
	if err != nil || details["workspaceId"] != "w1" || details["localPath"] != "/repo/w1" {
		t.Fatalf("find = %+v, %v", found.Details, err)
	}
	if _, err := run(t, backend, "workspace_find", `{"workspaceId": "w2"}`); err == nil {
		t.Fatal("found a workspace of another project")
	}
}

func TestCreateRunsATaskAndReportsIt(t *testing.T) {
	backend := &fakeBackend{}
	result, err := run(t, backend, "workspace_create", `{"branch": "fix", "taskRunPrompt": "Execute Task T-1"}`)
	if err != nil {
		t.Fatal(err)
	}
	if backend.created != (CreateRequest{
		OrganizationID: "o1", ProjectID: "p1", Branch: "fix", SourceBranch: "main", TaskRunPrompt: "Execute Task T-1",
	}) {
		t.Fatalf("created = %+v", backend.created)
	}
	if text(result) != "Created workspace w-new at /repo/new. Task run: started. Session: s9." {
		t.Fatalf("text = %q", text(result))
	}
}

func TestCloseDefaultsToTheSessionsWorkspace(t *testing.T) {
	backend := &fakeBackend{}
	result, err := run(t, backend, "workspace_close", `{}`)
	details, _ := result.Details.(map[string]any)
	if err != nil || backend.closed != "w1" || details["status"] != "closed" {
		t.Fatalf("close = %+v, %v", result.Details, err)
	}
}
