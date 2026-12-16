package app

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

func TestMethodTable_SkillMethodsHaveConcreteResults(t *testing.T) {
	count := 0
	for _, method := range MethodTable() {
		if strings.HasPrefix(method.Name, "pi.") || strings.HasPrefix(method.Name, "customize.") {
			t.Errorf("%s is still registered", method.Name)
		}
		if !strings.HasPrefix(method.Name, "skill.") {
			continue
		}
		count++
		if method.Result == nil || method.Result.Kind() == reflect.Interface {
			t.Errorf("%s has no concrete result: %v", method.Name, method.Result)
		}
	}
	if count != 6 {
		t.Fatalf("skill methods = %d, want 6", count)
	}
}

func TestMethodTable_RegistersTerminalMethods(t *testing.T) {
	want := map[string]bool{
		rpc.MethodTerminalStart: false, rpc.MethodTerminalSend: false,
		rpc.MethodTerminalStop: false, rpc.MethodTerminalKillProcess: false, rpc.MethodTerminalListSessions: false,
		rpc.MethodTerminalListPorts: false, rpc.MethodTerminalResize: false, rpc.MethodTerminalSubscribe: false,
		rpc.MethodTerminalUnsubscribe: false,
	}
	for _, method := range MethodTable() {
		if _, ok := want[method.Name]; ok {
			if method.Result == nil || (method.Name != rpc.MethodTerminalListPorts && method.Params == nil) {
				t.Errorf("missing type for %s: %+v", method.Name, method)
			}
			want[method.Name] = true
		}
	}
	for name, found := range want {
		if !found {
			t.Errorf("missing terminal method %s", name)
		}
	}
}

// TestMethodTable_RemoteAllowlist pins the methods a client may call through
// the relay. Changing the list is a decision: update it here on purpose.
func TestMethodTable_RemoteAllowlist(t *testing.T) {
	want := []string{
		"agent.listRecentSessions",
		"agentSession.abort",
		"agentSession.attach",
		"agentSession.getMessages",
		"agentSession.getState",
		"agentSession.listActive",
		"agentSession.listModels",
		"agentSession.listRoles",
		"agentSession.listSessions",
		"agentSession.listSkills",
		"agentSession.prompt",
		"agentSession.respondUi",
		"agentSession.setModel",
		"agentSession.setPermissionMode",
		"agentSession.setThinkingLevel",
		"agentSession.start",
		"agentSession.stop",
		"automation.get",
		"automation.list",
		"automation.listRuns",
		"automation.runNow",
		"automation.setStatus",
		"daemon.ping",
		"events.frontendStream",
		"file.diff",
		"git.branchDiff",
		"git.branchDiffSummary",
		"git.branchStatus",
		"git.branches",
		"git.commitDiff",
		"git.commitsToTarget",
		"git.listChanges",
		"localTask.get",
		"localTask.getDetails",
		"localTask.list",
		"localTask.listProjection",
		"localTask.readDocument",
		"preferences.get",
		"project.list",
		"project.listWithWorkspaces",
		"terminal.listSessions",
		"terminal.resize",
		"terminal.send",
		"terminal.start",
		"terminal.stop",
		"terminal.subscribe",
		"terminal.unsubscribe",
		"workspace.close",
		"workspace.create",
		"workspace.getPullRequest",
		"workspace.health",
		"workspace.listPullRequests",
		"workspace.refreshPullRequest",
	}
	var got []string
	for _, method := range MethodTable() {
		if method.Remote {
			got = append(got, method.Name)
		}
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("remote methods:\n got %q\nwant %q", got, want)
	}
}

func TestMethodTable_RemoteCallsToLocalMethodsAreForbidden(t *testing.T) {
	router := rpc.NewRouter()
	registerMethods(router, &services{}, nil, nil, nil)
	remote := rpc.NewRemoteConnection(nil)
	for _, method := range []string{
		rpc.MethodFileWrite,
		rpc.MethodTerminalKillProcess,
		rpc.MethodAppGetAccessToken,
		rpc.MethodAutomationCreate,
		rpc.MethodAutomationUpdate,
		rpc.MethodAutomationDelete,
		rpc.MethodAutomationTest,
		rpc.MethodAutomationRecentEvents,
		rpc.MethodAutomationTriggerTypes,
	} {
		_, err := router.Call(context.Background(), remote, method, nil)
		if got := rpc.MapError(err); got == nil || got.Code != rpc.CodeForbidden {
			t.Errorf("%s over the relay: error = %#v, want forbidden", method, got)
		}
	}
}
