package daemon

import (
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/agent/catalog"
	nodeagent "yishan/apps/cli/internal/agent/pi/chat"
	piauth "yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/analytics"
	"yishan/apps/cli/internal/clitools"
	contextstore "yishan/apps/cli/internal/desktopcontext"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/preferences"
	nodeproject "yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/scheduledjob"
	"yishan/apps/cli/internal/terminal"
	nodeworkspace "yishan/apps/cli/internal/workspace/service"
)

// MethodTable lists the typed RPC methods for the TypeScript contract generator.
// Registration only captures method values, so no service dependencies are needed.
// The Bootstrap startup test checks this metadata against the live router.
func MethodTable() []rpc.MethodInfo {
	router := rpc.NewRouter()
	(*nodeworkspace.Service)(nil).Register(router)
	registerHostRPC(router, nil)
	(*catalog.Service)(nil).Register(router)
	clitools.Register(router)
	(*memory.Service)(nil).RegisterConfigRPC(router, "")
	(*contextstore.Store)(nil).Register(router)
	(*preferences.Service)(nil).Register(router)
	(*account.Session)(nil).Register(router)
	(*terminal.Service)(nil).Register(router)
	(*nodeproject.Service)(nil).Register(router)
	(*localtask.Service)(nil).Register(router)
	(*analytics.Service)(nil).Register(router)
	(*scheduledjob.Service)(nil).Register(router)
	(*nodeagent.Service)(nil).Register(router)
	(*piauth.Store)(nil).RegisterProviderRPC(router)
	piauth.RegisterSkillRPC(router, nil)
	piauth.RegisterCustomizeRPC(router)
	return router.Methods()
}
