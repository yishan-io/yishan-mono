package recent

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

func staticSource(kind string, sessions ...RecentSession) Source {
	return Source{AgentKind: kind, List: func(string) ([]RecentSession, error) { return sessions, nil }}
}

func failingSource(kind string) Source {
	return Source{AgentKind: kind, List: func(string) ([]RecentSession, error) { return nil, errors.New("unreadable") }}
}

func ids(sessions []RecentSession) []string {
	out := make([]string, 0, len(sessions))
	for _, session := range sessions {
		out = append(out, session.AgentKind+":"+session.SessionID)
	}
	return out
}

func TestList_MergesMostRecentFirstAndLimits(t *testing.T) {
	service := NewService(
		staticSource("ys", RecentSession{SessionID: "y1", Timestamp: 2}, RecentSession{SessionID: "y0"}),
		staticSource("claude", RecentSession{SessionID: "c3", Timestamp: 3},
			RecentSession{SessionID: "c1", Timestamp: 1}),
	)
	sessions, err := service.List("/repo", 3)
	if err != nil {
		t.Fatal(err)
	}
	if got := ids(sessions); len(got) != 3 || got[0] != "claude:c3" || got[1] != "ys:y1" || got[2] != "claude:c1" {
		t.Fatalf("sessions = %v", got)
	}
}

func TestList_LeavesOutAFailingSource(t *testing.T) {
	service := NewService(staticSource("ys", RecentSession{SessionID: "y1"}), failingSource("claude"))
	sessions, err := service.List("/repo", 10)
	if err != nil {
		t.Fatal(err)
	}
	if got := ids(sessions); len(got) != 1 || got[0] != "ys:y1" {
		t.Fatalf("sessions = %v", got)
	}
}

func TestList_FailsWhenEverySourceFails(t *testing.T) {
	if _, err := NewService(failingSource("ys"), failingSource("claude")).List("/repo", 10); err == nil {
		t.Fatal("expected an error")
	}
}

func call(router *rpc.Router, params string) (any, error) {
	return router.Call(context.Background(), nil, rpc.MethodAgentListRecentSessions, json.RawMessage(params))
}

func TestListRPC(t *testing.T) {
	router := rpc.NewRouter()
	sessions := make([]RecentSession, 0, MaxLimit+5)
	for range MaxLimit + 5 {
		sessions = append(sessions, RecentSession{SessionID: "s"})
	}
	NewService(staticSource("ys", sessions...)).Register(router)

	for params, want := range map[string]int{`{"cwd":"/repo"}`: DefaultLimit, `{"cwd":"/repo","limit":2}`: 2,
		`{"cwd":"/repo","limit":500}`: MaxLimit} {
		result, err := call(router, params)
		if err != nil {
			t.Fatalf("%s: %v", params, err)
		}
		if got := len(result.(RecentSessionList).Sessions); got != want {
			t.Errorf("%s: %d sessions, want %d", params, got, want)
		}
	}
	for _, params := range []string{`{}`, `{"cwd":" "}`, `{"cwd":"/repo","limit":-1}`} {
		_, err := call(router, params)
		if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Errorf("%s: %v", params, err)
		}
	}
}
