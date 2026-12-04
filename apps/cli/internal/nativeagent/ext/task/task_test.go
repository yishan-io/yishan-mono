package task

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/localtask"
)

// fakeBackend keeps tasks in memory and records what the tools asked for.
type fakeBackend struct {
	Backend
	tasks   []localtask.Task
	created localtask.CreateParams
	listed  localtask.ListParams
	links   []localtask.LinkWorkspaceParams
	written []localtask.WriteDocumentParams
}

func ptr(value string) *string { return &value }

func (f *fakeBackend) Create(_ context.Context, req localtask.CreateParams) (localtask.Task, error) {
	f.created = req
	created := localtask.Task{ID: "t-new", ProjectID: req.ProjectID, Title: req.Title, Description: req.Description}
	f.tasks = append(f.tasks, created)
	return created, nil
}

func (f *fakeBackend) Get(_ context.Context, req localtask.IDParams) (localtask.Task, error) {
	for _, task := range f.tasks {
		if task.ID == req.ID {
			return task, nil
		}
	}
	return localtask.Task{}, localtask.ErrTaskNotFound
}

func (f *fakeBackend) List(_ context.Context, req localtask.ListParams) ([]localtask.Task, error) {
	f.listed = req
	return f.tasks, nil
}

func (f *fakeBackend) Search(_ context.Context, req localtask.SearchParams) ([]localtask.SearchResult, error) {
	results := make([]localtask.SearchResult, 0, len(f.tasks))
	for _, task := range f.tasks {
		results = append(results, localtask.SearchResult{Task: task})
	}
	return results, nil
}

func (f *fakeBackend) LinkWorkspace(
	_ context.Context, req localtask.LinkWorkspaceParams,
) (localtask.WorkspaceLink, error) {
	f.links = append(f.links, req)
	return localtask.WorkspaceLink{LocalTaskID: req.TaskID, WorkspaceID: req.WorkspaceID}, nil
}

func (f *fakeBackend) WriteDocument(
	_ context.Context, req localtask.WriteDocumentParams,
) (localtask.DocumentWriteResult, error) {
	f.written = append(f.written, req)
	return localtask.DocumentWriteResult{ID: req.ID, Document: req.Document}, nil
}

func run(t *testing.T, ops operations, name string, input string) (extension.AgentToolResult, error) {
	t.Helper()
	for _, definition := range ops.tools() {
		if definition.Name == name {
			return definition.Execute(t.Context(), "call-1", json.RawMessage(input), nil)
		}
	}
	t.Fatalf("no tool %s", name)
	return extension.AgentToolResult{}, nil
}

func text(result extension.AgentToolResult) string {
	return result.Content[0].(ai.TextContent).Text
}

func TestToolsAreThoseOfPiTaskWithValidSchemas(t *testing.T) {
	var names []string
	for _, definition := range (operations{}).tools() {
		names = append(names, definition.Name)
		var schema map[string]any
		if err := json.Unmarshal(definition.Parameters, &schema); err != nil || schema["type"] != "object" {
			t.Fatalf("%s schema: %v %v", definition.Name, err, schema)
		}
	}
	want := "task_start task_link_workspace task_list task_search task_read task_update task_write " +
		"task_append_note task_finish task_template_read"
	if got := strings.Join(names, " "); got != want {
		t.Fatalf("tools = %s", got)
	}
}

func TestStartCreatesATaskInTheProjectAndLinksIt(t *testing.T) {
	backend := &fakeBackend{}
	ops := operations{backend: backend, projectID: "p1", organizationID: "o1"}
	result, err := run(t, ops, "task_start",
		`{"title": " Fix it ", "goal": "Green CI", "acceptanceCriteria": ["tests pass"], "workspaceId": "w1"}`)
	if err != nil {
		t.Fatal(err)
	}
	created := backend.created
	if created.Title != "Fix it" || *created.ProjectID != "p1" || *created.OrganizationID != "o1" ||
		created.Description != "## Goal\n\nGreen CI\n\n## Acceptance Criteria\n\n- tests pass" {
		t.Fatalf("created = %+v", created)
	}
	if len(backend.links) != 1 || backend.links[0].WorkspaceID != "w1" || text(result) != "Started task t-new." {
		t.Fatalf("links = %+v, text = %q", backend.links, text(result))
	}
	if _, err := run(t, ops, "task_start", `{"title": "x", "description": "d", "goal": "g"}`); err == nil {
		t.Fatal("a description together with a goal was accepted")
	}
}

func TestToolsSeeOnlyTheSessionsProject(t *testing.T) {
	backend := &fakeBackend{tasks: []localtask.Task{
		{ID: "mine", ProjectID: ptr("p1"), Title: "Mine", Status: localtask.StatusNew},
		{ID: "other", ProjectID: ptr("p2"), Title: "Other"},
		{ID: "global", Title: "Global"},
	}}
	ops := operations{backend: backend, projectID: "p1"}
	result, err := run(t, ops, "task_list", `{"status": "new"}`)
	if err != nil || text(result) != "mine — new — Mine" || *backend.listed.ProjectID != "p1" ||
		len(backend.listed.Status) != 1 {
		t.Fatalf("list = %q, %v, filters %+v", text(result), err, backend.listed)
	}
	if _, err := run(t, ops, "task_read", `{"id": "other"}`); !errors.Is(err, errOutOfScope) {
		t.Fatalf("read of another project's task: %v", err)
	}
	global, err := run(t, operations{backend: backend}, "task_list", `{}`)
	if err != nil || text(global) != "global — "+" — Global" {
		t.Fatalf("list without a project = %q, %v", text(global), err)
	}
}

func TestToolsFindATaskByItsKey(t *testing.T) {
	backend := &fakeBackend{
		tasks: []localtask.Task{{ID: "t1", TaskKey: ptr("YS-7"), ProjectID: ptr("p1"), Title: "Seven"}},
	}
	ops := operations{backend: backend, projectID: "p1"}
	result, err := run(t, ops, "task_write", `{"id": "YS-7", "document": "plan", "content": "1. do it"}`)
	if err != nil || len(backend.written) != 1 || backend.written[0].ID != "t1" {
		t.Fatalf("write = %v, %+v", err, backend.written)
	}
	if text(result) != "Wrote plan.md for task YS-7." {
		t.Fatalf("text = %q", text(result))
	}
	details, _ := result.Details.(map[string]any)
	if details["document"] != "plan" || details["truncated"] != false {
		t.Fatalf("details = %+v", details)
	}
}
