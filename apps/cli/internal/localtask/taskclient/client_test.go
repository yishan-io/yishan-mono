package taskclient

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

// fakeConn answers each method with a canned JSON reply or error.
type fakeConn struct {
	replies map[string]any
	errs    map[string]error
	calls   []string
	params  []any
}

func (f *fakeConn) Call(method string, params any, out any) error {
	f.calls = append(f.calls, method)
	f.params = append(f.params, params)
	if err := f.errs[method]; err != nil {
		return err
	}
	encoded, err := json.Marshal(f.replies[method])
	if err != nil {
		return err
	}
	return json.Unmarshal(encoded, out)
}

func projectScope(id string) Scope { return Scope{ProjectID: &id} }

func task(id string, projectID *string) localtask.Task {
	return localtask.Task{ID: id, Title: id, ProjectID: projectID}
}

func TestScopeContainsAndFilter(t *testing.T) {
	p1, p2 := "p1", "p2"
	tasks := []localtask.Task{task("global", nil), task("one", &p1), task("two", &p2)}
	if got := (Scope{}).Filter(tasks); len(got) != 1 || got[0].ID != "global" {
		t.Fatalf("global filter = %+v", got)
	}
	if got := projectScope("p1").Filter(tasks); len(got) != 1 || got[0].ID != "one" {
		t.Fatalf("project filter = %+v", got)
	}
	if (Scope{}).Describe() != "global" || projectScope("p1").Describe() != "p1" {
		t.Fatal("Describe")
	}
}

func TestLoadRejectsTaskOfAnotherScope(t *testing.T) {
	p2 := "p2"
	conn := &fakeConn{replies: map[string]any{rpc.MethodLocalTaskGet: task("t1", &p2)}}
	_, err := Client{Conn: conn, Scope: projectScope("p1")}.Load("t1")
	var outOfScope *OutOfScopeError
	if !errors.As(err, &outOfScope) || err.Error() != "task t1 does not belong to scope p1" {
		t.Fatalf("err = %v", err)
	}
}

func TestLoadFallsBackToStableKey(t *testing.T) {
	p1 := "p1"
	keyed := task("t1", &p1)
	key := "YISHAN-12"
	keyed.TaskKey = &key
	conn := &fakeConn{
		errs:    map[string]error{rpc.MethodLocalTaskGet: &daemonclient.RPCError{Code: rpc.CodeNotFound}},
		replies: map[string]any{rpc.MethodLocalTaskSearch: []localtask.SearchResult{{Task: keyed}}},
	}
	got, err := Client{Conn: conn, Scope: projectScope("p1")}.Load(key)
	if err != nil || got.ID != "t1" {
		t.Fatalf("Load = %+v, %v", got, err)
	}
	request := conn.params[1].(SearchRequest)
	if request.Query != key || request.ProjectID == nil || *request.ProjectID != "p1" {
		t.Fatalf("search request = %+v", request)
	}
}

func TestLoadKeepsNotFoundWhenNoKeyMatches(t *testing.T) {
	notFound := &daemonclient.RPCError{Code: rpc.CodeNotFound}
	conn := &fakeConn{errs: map[string]error{rpc.MethodLocalTaskGet: notFound}}
	if _, err := (Client{Conn: conn}).Load("missing"); !errors.Is(err, notFound) {
		t.Fatalf("err = %v", err)
	}
}

func TestListAndSearchFilterScope(t *testing.T) {
	p1, p2 := "p1", "p2"
	conn := &fakeConn{replies: map[string]any{
		rpc.MethodLocalTaskList:   []localtask.Task{task("one", &p1), task("two", &p2)},
		rpc.MethodLocalTaskSearch: []localtask.SearchResult{{Task: task("two", &p2)}, {Task: task("one", &p1)}},
	}}
	client := Client{Conn: conn, Scope: projectScope("p1")}
	listed, err := client.List(ListRequest{})
	if err != nil || len(listed) != 1 || listed[0].ID != "one" {
		t.Fatalf("List = %+v, %v", listed, err)
	}
	found, err := client.Search(SearchRequest{Query: "x"})
	if err != nil || len(found) != 1 || found[0].ID != "one" {
		t.Fatalf("Search = %+v, %v", found, err)
	}
}

func TestStartLinksWorkspace(t *testing.T) {
	conn := &fakeConn{replies: map[string]any{rpc.MethodLocalTaskCreate: task("t1", nil)}}
	if _, err := (Client{Conn: conn}).Start(localtask.CreateParams{}, "ws-1"); err != nil {
		t.Fatal(err)
	}
	if strings.Join(conn.calls, ",") != rpc.MethodLocalTaskCreate+","+rpc.MethodLocalTaskLinkWorkspace {
		t.Fatalf("calls = %v", conn.calls)
	}
	conn = &fakeConn{
		replies: map[string]any{rpc.MethodLocalTaskCreate: task("t1", nil)},
		errs:    map[string]error{rpc.MethodLocalTaskLinkWorkspace: errors.New("gone")},
	}
	_, err := (Client{Conn: conn}).Start(localtask.CreateParams{}, "ws-1")
	if err == nil || err.Error() != "task t1 was created but could not be linked to workspace ws-1: gone" {
		t.Fatalf("err = %v", err)
	}
}

func TestSelectAgentTemplate(t *testing.T) {
	templates := localtask.TemplatesResult{
		AgentDefaultID: "b",
		Templates:      []localtask.Template{{ID: "a"}, {ID: "b"}},
	}
	if got, ok := SelectAgentTemplate(templates); !ok || got.ID != "b" {
		t.Fatalf("default = %+v, %v", got, ok)
	}
	templates.AgentDefaultID = "missing"
	if got, ok := SelectAgentTemplate(templates); !ok || got.ID != "a" {
		t.Fatalf("fallback = %+v, %v", got, ok)
	}
	if _, ok := SelectAgentTemplate(localtask.TemplatesResult{}); ok {
		t.Fatal("empty templates should report false")
	}
}

func TestDescriptionSections(t *testing.T) {
	got := DescriptionSections("Repair login", "", []string{"Login works", "Tests pass"})
	want := "## Goal\n\nRepair login\n\n## Acceptance Criteria\n\n- Login works\n- Tests pass"
	if got != want {
		t.Fatalf("DescriptionSections = %q, want %q", got, want)
	}
	if DescriptionSections("", "", nil) != "" {
		t.Fatal("no sections should give an empty description")
	}
}
