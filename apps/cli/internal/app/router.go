package app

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

// routerServices names the services buildNamespaceRouter wires. Fields a
// caller does not need may be left nil. The struct and the function go away
// once every namespace registers itself: app.go then creates the router and
// calls each service's Register.
type routerServices struct {
	Agent        *nodeagent.Service
	Workspace    *nodeworkspace.Service
	Terminal     *nodeterminal.Service
	Project      *nodeproject.Service
	System       *nodesystem.Service
	LocalTask    *nodelocaltask.Service
	Overview     *nodeoverview.Service
	ScheduledJob *nodescheduledjob.Service
}

// buildNamespaceRouter composes the typed methods registered by each service.
func buildNamespaceRouter(svcs routerServices) *rpc.Router {
	agentSvc, workspaceSvc, terminalSvc, projectSvc := svcs.Agent, svcs.Workspace, svcs.Terminal, svcs.Project
	systemSvc, localTaskSvc := svcs.System, svcs.LocalTask
	overviewSvc, scheduledJobSvc := svcs.Overview, svcs.ScheduledJob
	router := rpc.NewRouter()
	workspaceSvc.Register(router)
	systemSvc.Register(router)
	terminalSvc.Register(router)
	projectSvc.Register(router)
	localTaskSvc.Register(router)
	overviewSvc.Register(router)
	scheduledJobSvc.Register(router)
	agentSvc.Register(router)
	return router
}

// MethodTable lists the typed RPC methods of the daemon. It builds the router
// through the same code as the daemon, with no services: registration only
// captures method values. The TypeScript contract generator reads it.
func MethodTable() []rpc.MethodInfo {
	return buildNamespaceRouter(routerServices{}).Methods()
}
