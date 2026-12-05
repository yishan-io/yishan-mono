package app

import (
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
