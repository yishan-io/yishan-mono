package daemon

import (
	"context"
	"encoding/json"
	"testing"
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/agent/catalog"
	"yishan/apps/cli/internal/clitools"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/rpc"
)

func TestHostRPC_RejectMissingRequiredValues(t *testing.T) {
	router := rpc.NewRouter()
	(*catalog.Service)(nil).Register(router)
	clitools.Register(router)
	(*account.Session)(nil).Register(router)
	for _, test := range []struct{ method, params string }{
		{rpc.MethodAgentListModels, `{}`},
		{rpc.MethodAgentListModels, `{"agentKind":""}`},
		{rpc.MethodCLIToolInstall, `{"toolId":""}`},
		{rpc.MethodAppPersistAuthTokens, `{"accessToken":""}`},
	} {
		_, err := router.Call(context.Background(), nil, test.method, json.RawMessage(test.params))
		if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Fatalf("%s %s: %v", test.method, test.params, err)
		}
	}
}

func TestHostRPC_RegistersRetainedMethodsAndRemovesUnusedOnes(t *testing.T) {
	router := rpc.NewRouter()
	registerHostRPC(router, nil)
	(*catalog.Service)(nil).Register(router)
	clitools.Register(router)
	(*account.Session)(nil).Register(router)
	registered := map[string]bool{}
	for _, method := range router.Methods() {
		registered[method.Name] = method.Result != nil
	}
	for _, name := range []string{
		rpc.MethodDaemonPing, rpc.MethodFrontendEventsStream, rpc.MethodAgentListModels,
		rpc.MethodCLIToolListStatuses, rpc.MethodCLIToolInstall, rpc.MethodCLIToolUninstall,
		rpc.MethodAppPersistAuthTokens, rpc.MethodAppGetAccessToken, rpc.MethodAppCheckAuthStatus,
		rpc.MethodAppLogout, rpc.MethodAppReloadAuthConfig,
	} {
		if !registered[name] {
			t.Errorf("missing typed method %s", name)
		}
	}
	for _, name := range []string{"agent.listDetectionStatuses", "integration.githubStatus", "tokenUsage.debugState"} {
		_, err := router.Call(context.Background(), nil, name, nil)
		if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeMethodNotFound {
			t.Errorf("removed %s: %v", name, err)
		}
	}
}

func TestHostRPC_EventStreamAcceptsMissingParamsAndClosedConnection(t *testing.T) {
	router := rpc.NewRouter()
	registerHostRPC(router, eventbus.NewHub())
	connection := rpc.NewConnection(nil)
	connection.Close()
	got, err := router.Call(context.Background(), connection, rpc.MethodFrontendEventsStream, nil)
	if err != nil || got != (FrontendEventsStreamResult{Subscribed: true}) {
		t.Fatalf("stream acknowledgement = %#v, %v", got, err)
	}
}
