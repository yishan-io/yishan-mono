package app

import (
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/clitools"
	"yishan/apps/cli/internal/eventbus"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/relay"
)

// MethodTable lists the typed RPC methods for the TypeScript contract generator.
// Registration only captures method values, so a zero services value is
// enough. The Bootstrap startup test checks this metadata against the live
// router.
func MethodTable() []rpc.MethodInfo {
	router := rpc.NewRouter()
	registerMethods(router, &services{}, nil, nil, nil)
	return router.Methods()
}

// registerMethods binds every RPC namespace. It is the only list of them: the
// live router and MethodTable both use it.
func registerMethods(
	router *rpc.Router,
	svc *services,
	session *account.Session,
	events *eventbus.Bus,
	relayClient *relay.Client,
) {
	svc.Workspaces.Register(router)
	registerHostRPC(router, events)
	svc.Models.Register(router)
	clitools.Register(router)
	svc.Recent.Register(router)
	svc.Memory.Register(router)
	svc.MemoryExtraction.Register(router)
	svc.Preferences.Register(router)
	svc.DefaultModel.Register(router)
	session.Register(router)
	relayClient.Register(router)
	svc.Terminals.Register(router)
	svc.Projects.Register(router)
	svc.LocalTasks.Register(router)
	svc.Analytics.Register(router)
	svc.Automations.Register(router)
	svc.Webhooks.Register(router)
	svc.GitHub.Register(router)
	svc.Skills.Register(router)
	svc.Browser.Register(router)
	svc.ComputerUse.Register(router)
	svc.SubscriptionUsage.Register(router)
	svc.Sandbox.Register(router)
	svc.nativeAgentRPC().Register(router)
	svc.SideQuestions.Register(router)
	svc.Points.Register(router)
}
