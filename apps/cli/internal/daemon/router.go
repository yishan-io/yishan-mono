package daemon

import (
	nodeagent "yishan/apps/cli/internal/node/agent"
	nodelocaltask "yishan/apps/cli/internal/node/localtask"
	nodeoverview "yishan/apps/cli/internal/node/overview"
	nodeproject "yishan/apps/cli/internal/node/project"
	nodescheduledjob "yishan/apps/cli/internal/node/scheduledjob"
	nodesystem "yishan/apps/cli/internal/node/system"
	nodeterminal "yishan/apps/cli/internal/node/terminal"
	nodeworkspace "yishan/apps/cli/internal/node/workspace"
	"yishan/apps/cli/internal/rpc"
)

// MethodTable lists the typed RPC methods for the TypeScript contract generator.
// Registration only captures method values, so no service dependencies are needed.
// The Bootstrap startup test checks this metadata against the live router.
func MethodTable() []rpc.MethodInfo {
	router := rpc.NewRouter()
	(*nodeworkspace.Service)(nil).Register(router)
	(*nodesystem.Service)(nil).Register(router)
	(*nodeterminal.Service)(nil).Register(router)
	(*nodeproject.Service)(nil).Register(router)
	(*nodelocaltask.Service)(nil).Register(router)
	(*nodeoverview.Service)(nil).Register(router)
	(*nodescheduledjob.Service)(nil).Register(router)
	(*nodeagent.Service)(nil).Register(router)
	return router.Methods()
}
