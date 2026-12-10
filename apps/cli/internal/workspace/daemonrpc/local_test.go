package daemonrpc

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

type fakeCaller struct {
	projects []ProjectWorkspaces
	err      error
	method   string
}

func (c *fakeCaller) Call(_ context.Context, method string, _ any, out any) error {
	c.method = method
	if c.err != nil {
		return c.err
	}
	encoded, err := json.Marshal(c.projects)
	if err != nil {
		return err
	}
	return json.Unmarshal(encoded, out)
}

func testProjects() []ProjectWorkspaces {
	return []ProjectWorkspaces{
		{ID: "p1", Name: "One", Workspaces: []LocalWorkspace{{ID: "w1", ProjectID: "p1"}}},
		{ID: "p2", Name: "Two", Workspaces: []LocalWorkspace{{ID: "w2", ProjectID: "p2"}}},
	}
}

func TestFlattenWorkspaces(t *testing.T) {
	all, names := FlattenWorkspaces(testProjects(), "")
	if len(all.Workspaces) != 2 || names["p1"] != "One" || names["p2"] != "Two" {
		t.Fatalf("all = %+v, names = %v", all, names)
	}
	one, _ := FlattenWorkspaces(testProjects(), "p2")
	if len(one.Workspaces) != 1 || one.Workspaces[0].ID != "w2" {
		t.Fatalf("filtered = %+v", one)
	}
	none, _ := FlattenWorkspaces(nil, "")
	if none.Workspaces == nil {
		t.Fatal("empty list must encode as [], not null")
	}
}

func TestListProjectWorkspaces(t *testing.T) {
	caller := &fakeCaller{projects: testProjects()}
	projects, err := ListProjectWorkspaces(context.Background(), caller)
	if err != nil || len(projects) != 2 || caller.method != "project.listWithWorkspaces" {
		t.Fatalf("projects = %+v, err = %v, method = %q", projects, err, caller.method)
	}
	failing := &fakeCaller{err: errors.New("down")}
	if _, err := ListProjectWorkspaces(context.Background(), failing); err == nil ||
		err.Error() != "list workspaces from the daemon: down" {
		t.Fatalf("err = %v", err)
	}
}

func TestFindWorkspace(t *testing.T) {
	caller := &fakeCaller{projects: testProjects()}
	found, err := FindWorkspace(context.Background(), caller, "p1", "w1")
	if err != nil || found.ID != "w1" {
		t.Fatalf("found = %+v, %v", found, err)
	}
	_, err = FindWorkspace(context.Background(), caller, "p1", "w2")
	if err == nil || !strings.Contains(err.Error(), "workspace w2 was not found in project p1") {
		t.Fatalf("err = %v", err)
	}
}
