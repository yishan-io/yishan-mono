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

// buildNamespaceRouter wires the JSON-RPC namespace routing table. Each
// namespace has one transport owner: the rpc namespace handlers own decoding
// and call exactly one typed service method; the daemon implements the
// services. The agent namespaces (pi/skill/customize) route through the rpc
// AgentHandler into the daemon's AgentService implementation.
func buildNamespaceRouter(svcs routerServices) *rpc.Router {
	agentSvc, workspaceSvc, terminalSvc, projectSvc := svcs.Agent, svcs.Workspace, svcs.Terminal, svcs.Project
	systemSvc, localTaskSvc := svcs.System, svcs.LocalTask
	overviewSvc, scheduledJobSvc := svcs.Overview, svcs.ScheduledJob
	router := rpc.NewRouter()
	router.Register("list", &rpc.WorkspaceHandler{Services: workspaceSvc})
	router.Register("workspace", &rpc.WorkspaceHandler{Services: workspaceSvc})
	router.Register("context", &rpc.ContextHandler{Services: systemSvc})
	workspaceSvc.RegisterGit(router)
	router.Register("file", &rpc.FileHandler{Services: workspaceSvc})
	router.Register("terminal", &rpc.TerminalHandler{Services: terminalSvc})
	router.Register("memory", &rpc.MemoryHandler{Services: systemSvc})
	router.Register("preferences", &rpc.PreferencesHandler{Services: systemSvc})
	projectSvc.Register(router)
	router.Register("localTask", &rpc.LocalTaskHandler{Services: localTaskSvc})
	router.Register("overview", &rpc.OverviewHandler{Services: overviewSvc})
	router.Register("scheduledJob", &rpc.ScheduledJobHandler{Services: scheduledJobSvc})
	router.Register("system", &rpc.SystemHandler{Services: systemSvc})
	router.Register("pi", &rpc.AgentHandler{Pi: agentSvc, Skill: agentSvc, Customize: agentSvc})
	router.Register("skill", &rpc.AgentHandler{Pi: agentSvc, Skill: agentSvc, Customize: agentSvc})
	router.Register("customize", &rpc.AgentHandler{Pi: agentSvc, Skill: agentSvc, Customize: agentSvc})
	return router
}

// MethodTable lists the typed RPC methods of the daemon. It builds the router
// through the same code as the daemon, with no services: registration only
// captures method values. The TypeScript contract generator reads it.
func MethodTable() []rpc.MethodInfo {
	return buildNamespaceRouter(routerServices{}).Methods()
}
