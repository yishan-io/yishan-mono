// Package service implements the workspace application service for the workspace.*,
// file.*, and git.* RPC namespaces: workspace lifecycle application
// operations (create/close/folder/health/hydrate/persist/relay/watch) and the
// workspace-scoped file and git capability operations. It receives a small
// dependency set and never imports the composition root or the daemon.
package service

import (
	"context"
	"sync"

	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	term "yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspacepr "yishan/apps/cli/internal/workspace/pr"

	workspacestore "yishan/apps/cli/internal/workspace/store"
)

// AgentUsage lists and clears agents recorded for a workspace.
type AgentUsage interface {
	List(workspaceID string) []string
	Clear(workspaceID string)
}

// CreateFollowUp handles the optional task run before completion is published.
type CreateFollowUp interface {
	AfterCreate(plan workspace.CreatePlan, created workspace.Workspace) workspace.TaskRunResult
}

// Deps are the explicit dependencies of the workspace application service.
type Deps struct {
	Registry *instance.Registry
	// WorkspaceStore is the workspace record store; nil disables local persistence.
	WorkspaceStore   *workspacestore.Workspaces
	PullRequestStore interface {
		ListPRsByWorkspace(context.Context, string) ([]workspace.PullRequestHistory, error)
	}
	Files            *files.FS
	Git              *git.Client
	GitHub           *github.Client
	InspectLocalPath func(context.Context, string) (git.InspectResult, error)
	Terminals        *term.Manager

	Memory       *memory.Service
	TokenUsage   tokenusage.Collector
	Events       *eventbus.Hub
	Watchers     *watch.Manager
	PRTracker    *workspacepr.Tracker
	CleanupStore *workspacestore.Cleanups
	ListProjects func(context.Context, string) ([]project.Project, error)
	// Project returns one stored project, and false when there is none.
	Project     func(context.Context, string) (project.Project, bool, error)
	NodeID      string
	LogFilePath string

	// CreateFollowUp is attached after the agent service is composed.
	CreateFollowUp CreateFollowUp
	// Usage tracks which agents ran per workspace for close-time summarization.
	Usage AgentUsage

	// WorkspaceAvailabilityChanged refreshes consumers whose roots depend on
	// the set of resolvable local workspaces.
	WorkspaceAvailabilityChanged func()

	// Local Task workspace associations are injected by app to keep this
	// service independent from localtask.
	LinkLocalTaskWorkspace   func(context.Context, string, string) error
	UnlinkLocalTaskWorkspace func(context.Context, string) error

	// BeginAgentCleanup is attached after the agent service is composed.
	BeginAgentCleanup func(context.Context, string) (AgentCleanup, error)

	// ServerCtx is the long-lived context RPC handlers use for server-side
	// work.
	ServerCtx context.Context
}

// Service serves the list, workspace.*, file.* and git.* RPC methods (see
// Register) and owns the workspace lifecycle.
type Service struct {
	deps Deps

	// background ends when the daemon stops.
	background       context.Context
	cancelBackground context.CancelFunc

	cleanupMu       sync.Mutex
	runningCleanups map[string]struct{}

	createMu               sync.Mutex
	reservedCreateNames    map[string]struct{}
	reservedCreateBranches map[string]struct{}

	// branches caches git.branches results.
	branches branchLists

	// router is the namespace routing table for tests (callRPCForTest routes
	// through the same path rpc.Server uses for live connections). Production
	// composes the router in internal/daemon and leaves this nil.
	router *rpc.Router
}

// New builds the workspace application service.
func New(deps Deps) *Service {
	if deps.ServerCtx == nil {
		deps.ServerCtx = context.Background()
	}
	background, cancelBackground := context.WithCancel(deps.ServerCtx)
	return &Service{
		deps:                   deps,
		background:             background,
		cancelBackground:       cancelBackground,
		runningCleanups:        make(map[string]struct{}),
		reservedCreateNames:    make(map[string]struct{}),
		reservedCreateBranches: make(map[string]struct{}),
	}
}

// SetCreateFollowUp attaches the task-run follow-up after the agent service is composed.
func (s *Service) SetCreateFollowUp(followUp CreateFollowUp) {
	s.deps.CreateFollowUp = followUp
}

// SetAgentCleanupLifecycle attaches agent cleanup after the agent service is composed.
func (s *Service) SetAgentCleanupLifecycle(begin func(context.Context, string) (AgentCleanup, error)) {
	s.deps.BeginAgentCleanup = begin
}

// clearAgentUsage drops the recorded agents for a workspace (close-time
// cleanup).
func (s *Service) clearAgentUsage(workspaceID string) {
	if s.deps.Usage != nil {
		s.deps.Usage.Clear(workspaceID)
	}
}

// getAgentUsage returns the agents recorded for a workspace.
func (s *Service) getAgentUsage(workspaceID string) []string {
	return s.deps.Usage.List(workspaceID)
}

func (s *Service) serverContext() context.Context {
	if s.deps.ServerCtx != nil {
		return s.deps.ServerCtx
	}
	return context.Background()
}

// CreateResult is the synchronous result of a create request; the actual
// create executes asynchronously.
type CreateResult struct {
	ID            string
	Status        string
	WorkspaceName string
	Branch        string
}

// AgentCleanup finishes the admission barrier for a workspace close.
type AgentCleanup interface {
	Abort()
	Commit()
}
