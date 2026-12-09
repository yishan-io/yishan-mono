package project_test

import (
	"context"
	"encoding/json"
	"testing"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"

	"yishan/apps/cli/internal/rpc"
)

func TestRegister_RegistersEveryProjectMethod(t *testing.T) {
	router := rpc.NewRouter()
	(*project.Service)(nil).Register(router)
	var names []string
	for _, info := range router.Methods() {
		names = append(names, info.Name)
	}
	want := []string{
		rpc.MethodProjectCreate, rpc.MethodProjectDelete, rpc.MethodProjectEnsureTaskPrefix, rpc.MethodProjectList,
		rpc.MethodProjectListWithWkspaces, rpc.MethodProjectPromoteGit, rpc.MethodProjectReorder,
		rpc.MethodProjectReorderWkspaces, rpc.MethodProjectUpdate, rpc.MethodProjectUpgradeToGit,
	}
	if len(names) != len(want) {
		t.Fatalf("registered %v, want %v", names, want)
	}
	for i := range want {
		if names[i] != want[i] {
			t.Fatalf("registered %v, want %v", names, want)
		}
	}
}

// A project with no live workspaces must reach the desktop with an empty
// workspaces list, and an organization with no projects with an empty list.
func TestProjectResultsEncodeEmptyListsNotNull(t *testing.T) {
	svc, database := newLocalTestService(t)
	router := rpc.NewRouter()
	svc.Register(router)
	project := project.Project{ID: "p1", Name: "Local", SourceType: "unknown"}
	if err := projectstore.NewProjects(database).Create(context.Background(), project, nil); err != nil {
		t.Fatalf("create: %v", err)
	}
	call := func(method string, params string) string {
		result, err := router.Call(context.Background(), &rpc.Connection{}, method, json.RawMessage(params))
		if err != nil {
			t.Fatalf("%s: %v", method, err)
		}
		encoded, err := rpc.EncodeResult(result)
		if err != nil {
			t.Fatalf("encode %s: %v", method, err)
		}
		return string(encoded.(json.RawMessage))
	}
	var projects []struct {
		Workspaces *[]json.RawMessage `json:"workspaces"`
	}
	if err := json.Unmarshal(
		[]byte(call(rpc.MethodProjectListWithWkspaces, `{}`)),
		&projects,
	); err != nil {
		t.Fatal(err)
	}
	if len(projects) != 1 || projects[0].Workspaces == nil || len(*projects[0].Workspaces) != 0 {
		t.Fatalf("workspaces must be an empty list, got %#v", projects)
	}
	if got := call(rpc.MethodProjectReorder, `{"projectIds":["p1"]}`); got != `{"ok":true}` {
		t.Fatalf("reorder = %s", got)
	}
}
