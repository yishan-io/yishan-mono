// Package chat implements the application service for the pi.*, skill.*, and
// customize.* RPC namespaces: pi session lifecycle, provider auth, skill and
// extension management, and task runs attached to workspace creation. It
// receives a small dependency set and never imports the composition root or
// the daemon.
package chat

import (
	"context"
	"sync"

	modellist "yishan/apps/cli/internal/agent/catalog"
	agentmanager "yishan/apps/cli/internal/agent/pi/chat/process"
	"yishan/apps/cli/internal/agent/pi/chat/session"
	piauth "yishan/apps/cli/internal/agent/pi/home"
	contextstore "yishan/apps/cli/internal/desktopcontext"
	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/rpc"
	term "yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
)

// WorkspaceResolver resolves an open workspace instance by id (skill active
// workspace). The workspace application service implements it.
type WorkspaceResolver interface {
	GetWorkspace(workspaceID string) (workspace.Workspace, error)
}

// Deps are the explicit dependencies of the agent application service.
type Deps struct {
	// Workspace resolves workspace-scoped handles (skill active workspace).
	Workspace    WorkspaceResolver
	AgentMgr     *agentmanager.Manager
	PIAuth       *piauth.Store
	ModelList    *modellist.Service
	Events       *eventbus.Hub
	Terminals    *term.Manager
	ContextStore *contextstore.Store

	// AgentLifecycleCtx bounds pi agent process lifetimes.
	AgentLifecycleCtx context.Context
	// AgentLifecycleCancel cancels AgentLifecycleCtx (daemon shutdown).
	AgentLifecycleCancel context.CancelFunc
	// ServerCtx is the long-lived context RPC handlers use for server-side
	// work.
	ServerCtx context.Context
	// DaemonWSEndpoint is injected into every Pi child process.
	DaemonWSEndpoint string
}

// Service implements the pi.*, skill.*, and customize.* RPC namespaces and
// owns the pi session registry and the desktop-connection tracking used to
// decide how task runs execute. Each method is named after the wire method
// tail; the service type already carries the namespace.
type Service struct {
	deps Deps

	// piSessions owns the pi agent session registry (maps + mutexes live in
	// internal/agent/pi/chat/session); the service only coordinates through it.
	piSessions *session.Registry
	// stopProcess is overridden by focused tests to exercise cleanup failures.
	stopProcess func(*agentmanager.Session) error
	// afterProcessStart is a focused-test barrier for the manager/register gap.
	afterProcessStart func()
	// afterWorkspaceClaims is a focused-test barrier after workspace stop coalescing.
	afterWorkspaceClaims func()
	// afterAttachWaitForStart is a focused-test barrier before attach waits for
	// registry metadata after observing a manager-visible process.
	afterAttachWaitForStart func()
	// afterStopClaim is a focused-test barrier after pi.stop publishes its claim.
	afterStopClaim func()
	// afterStartStopConflict is a focused-test barrier after pi.start observes
	// a live process and before it waits for the published stop result.
	afterStartStopConflict func()
	// afterWorkspaceStopWaiter is a focused-test barrier for a coalesced caller.
	afterWorkspaceStopWaiter func()

	workspaceStopsMu sync.Mutex
	workspaceStops   map[string]*workspaceStop

	// desktopConns tracks live WebSocket connections tagged as the Yishan
	// desktop app (client=desktop). Used to decide how task runs attached to
	// workspace creation execute: agent chat tab when a desktop UI is
	// connected, pi CLI terminal otherwise (headless/remote daemons).
	desktopConnsMu sync.Mutex
	desktopConns   map[*rpc.Connection]struct{}

	// router is the namespace routing table for tests (callRPCForTest routes
	// through the same path rpc.Server uses for live connections). Production
	// composes the router in internal/daemon and leaves this nil.
	router *rpc.Router
}

// NewService builds the agent application service.
func NewService(deps Deps) *Service {
	if deps.AgentLifecycleCtx == nil {
		deps.AgentLifecycleCtx = context.Background()
	}
	return &Service{
		deps:           deps,
		piSessions:     session.NewRegistry(),
		stopProcess:    func(proc *agentmanager.Session) error { return proc.Close() },
		desktopConns:   make(map[*rpc.Connection]struct{}),
		workspaceStops: make(map[string]*workspaceStop),
	}
}

// Register binds pi, skill and customization methods without changing their behavior.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterConn(router, rpc.MethodPiStart, s.Start)
	rpc.RegisterConn(router, rpc.MethodPiAttach, s.Attach)
	rpc.Register(router, rpc.MethodPiStop, s.Stop)
	rpc.Register(router, rpc.MethodPiSend, s.Send)
	rpc.Register(router, rpc.MethodPiListSessions, s.ListSessions)
	rpc.RegisterNoParams(router, rpc.MethodPiListActiveSessions, s.ListActiveSessions)
	rpc.Register(router, rpc.MethodPiGetSessionFile, s.GetSessionFile)
	rpc.Register(router, rpc.MethodPiRename, s.Rename)
	rpc.RegisterNoParams(router, rpc.MethodPiListProviders, s.ListProviders)
	rpc.Register(router, rpc.MethodPiSaveProvider, s.SaveProvider)
	rpc.Register(router, rpc.MethodPiRemoveProvider, s.RemoveProvider)
	rpc.RegisterNoParams(router, rpc.MethodSkillList, s.List)
	rpc.Register(router, rpc.MethodSkillDetail, s.Detail)
	rpc.Register(router, rpc.MethodSkillAdd, s.Add)
	rpc.Register(router, rpc.MethodSkillRemove, s.Remove)
	rpc.Register(router, rpc.MethodSkillUpdate, s.Update)
	rpc.RegisterNoParams(router, rpc.MethodSkillUpdateAll, s.UpdateAll)
	rpc.RegisterNoParams(router, rpc.MethodCustomizeToolsList, s.ToolsList)
	rpc.RegisterNoParams(router, rpc.MethodCustomizeExtensionsList, s.ExtensionsList)
	rpc.Register(router, rpc.MethodCustomizeExtensionsInstall, s.ExtensionsInstall)
	rpc.Register(router, rpc.MethodCustomizeExtensionsRemove, s.ExtensionsRemove)
	rpc.Register(router, rpc.MethodCustomizeExtensionsUpdate, s.ExtensionsUpdate)
	rpc.RegisterNoParams(router, rpc.MethodCustomizeAgentsList, s.AgentsList)
	rpc.Register(router, rpc.MethodCustomizeAgentsDetail, s.AgentsDetail)
	rpc.Register(router, rpc.MethodCustomizeAgentsCreate, s.AgentsCreate)
	rpc.Register(router, rpc.MethodCustomizeAgentsUpdate, s.AgentsUpdate)
	rpc.Register(router, rpc.MethodCustomizeAgentsRemove, s.AgentsRemove)
	rpc.Register(router, rpc.MethodCustomizeAgentsRestore, s.AgentsRestore)
}

// Shutdown stops pi agent processes and marks the service as shutting down:
// pi.start is rejected afterwards. The composition root calls this as part of
// App.Close; tests use it to simulate daemon shutdown.
func (s *Service) Shutdown() {
	if s.deps.AgentLifecycleCancel != nil {
		s.deps.AgentLifecycleCancel()
	}
	if s.deps.AgentMgr != nil {
		s.deps.AgentMgr.StopAll()
	}
}

// TrackDesktop records a desktop-app connection; UntrackDesktop removes it.
// The transport connection handler delegates here.
func (s *Service) TrackDesktop(connection *rpc.Connection) {
	s.desktopConnsMu.Lock()
	s.desktopConns[connection] = struct{}{}
	s.desktopConnsMu.Unlock()
}

// UntrackDesktop removes a desktop-app connection.
func (s *Service) UntrackDesktop(connection *rpc.Connection) {
	s.desktopConnsMu.Lock()
	delete(s.desktopConns, connection)
	s.desktopConnsMu.Unlock()
}

// HasDesktopUI reports whether a Yishan desktop app connection is currently
// attached to this daemon.
func (s *Service) HasDesktopUI() bool {
	s.desktopConnsMu.Lock()
	defer s.desktopConnsMu.Unlock()
	return len(s.desktopConns) > 0
}

// DaemonWSEndpoint returns the app-owned endpoint configured for Pi children.
func (s *Service) DaemonWSEndpoint() string {
	return s.deps.DaemonWSEndpoint
}
