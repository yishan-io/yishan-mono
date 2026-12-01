package daemon

import (
	"context"
	"reflect"
	"strings"
	"testing"

	nodeagent "yishan/apps/cli/internal/agent/pi/chat"
	"yishan/apps/cli/internal/rpc"
)

func TestMethodTable_AgentNamespacesHaveConcreteResults(t *testing.T) {
	count := 0
	for _, method := range MethodTable() {
		if !strings.HasPrefix(method.Name, "pi.") && !strings.HasPrefix(method.Name, "skill.") &&
			!strings.HasPrefix(method.Name, "customize.") {
			continue
		}
		count++
		if method.Result == nil || method.Result.Kind() == reflect.Interface {
			t.Errorf("%s has no concrete result: %v", method.Name, method.Result)
		}
	}
	if count != 28 {
		t.Fatalf("agent methods = %d, want 28", count)
	}
	router := rpc.NewRouter()
	(*nodeagent.Service)(nil).Register(router)
	_, err := router.Call(context.Background(), nil, "skill.info", nil)
	if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeMethodNotFound {
		t.Fatalf("removed skill.info: %v", err)
	}
}

func TestMethodTable_RegistersTerminalMethods(t *testing.T) {
	want := map[string]bool{
		rpc.MethodTerminalStart: false, rpc.MethodTerminalSend: false, rpc.MethodTerminalRead: false,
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
