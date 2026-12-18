package nativeagent

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/Pi-in-Go/PiG/ai"
	// Links the providers PiG keeps outside ai, such as Amazon Bedrock, so
	// every model the agent lists can run.
	_ "github.com/Pi-in-Go/PiG/ai/all"
	"github.com/Pi-in-Go/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/ext/agentlimits"
	"yishan/apps/cli/internal/nativeagent/ext/automationtool"
	browsertool "yishan/apps/cli/internal/nativeagent/ext/browser"
	"yishan/apps/cli/internal/nativeagent/ext/codegraph"
	"yishan/apps/cli/internal/nativeagent/ext/lsp"
	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
	memorytool "yishan/apps/cli/internal/nativeagent/ext/memory"
	"yishan/apps/cli/internal/nativeagent/ext/providerobserver"
	"yishan/apps/cli/internal/nativeagent/ext/pullrequest"
	"yishan/apps/cli/internal/nativeagent/ext/task"
	"yishan/apps/cli/internal/nativeagent/ext/webfetch"
	workspacetool "yishan/apps/cli/internal/nativeagent/ext/workspace"
	"yishan/apps/cli/internal/nativeagent/history"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/nativeagent/resource"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/nativeagent/skills"
	"yishan/apps/cli/internal/sandbox"
)

var (
	// ErrClosed is returned by Open after Close.
	ErrClosed = errors.New("ys agent: closed")
	// ErrSessionExists is returned by Open when the session id is already open.
	ErrSessionExists = errors.New("ys session: already open")
)

// Options configures an Agent. Every path is explicit: the agent never falls
// back to PiG's own directories (~/.pig, $PIG_HOME) or to an auth.json file.
type Options struct {
	// AgentDir holds the agent's settings, model catalogs and user skills.
	AgentDir string
	// SessionsRoot is the root of the session transcripts; each cwd gets its
	// own subdirectory (see SessionDirFor).
	SessionsRoot string
	// Credentials is the provider credential store. Nil selects an empty
	// in-memory store.
	Credentials ai.CredentialStore
	// AllowModelNetwork lets RefreshModels fetch catalogs over the network.
	AllowModelNetwork bool
	// Extensions are native extensions bound to every session.
	Extensions []extension.InlineExtension
	// ScopedExtensions builds native extensions for one session from its scope.
	ScopedExtensions func(scope.Scope) []extension.InlineExtension
	// Tools are the daemon services behind the tools that act on the user's
	// work; a nil service leaves its tools out.
	Tools Tools
	// StopGrace overrides session.DefaultStopGrace.
	StopGrace time.Duration
	// DeviceID identifies this installation to sign-ins that ask for one
	// (OpenAI's agent host id). Empty sends none.
	DeviceID string
	// UserHome is where the user's ~/.agents/skills lives; empty uses the
	// process's home directory.
	UserHome string
	// DefaultModel is the user's default model, which new sessions and
	// completions without a model of their own use; nil leaves the choice to
	// the agent settings.
	DefaultModel func() session.ModelRef
	// SecretSealer encrypts the MCP servers' sign-ins at rest; nil keeps them
	// in a plain file.
	SecretSealer mcpservers.Sealer
	// BuiltinMCP are the MCP servers Yishan provides itself, such as
	// computer use, and the hooks that follow their use.
	BuiltinMCP mcpservers.Builtins
	// ProviderObserver observes model responses and provider stream events;
	// the zero value observes none.
	ProviderObserver providerobserver.Observer
	// Sandbox limits or records where sessions write and which domains they
	// reach; nil does neither.
	Sandbox *sandbox.Service
}

// Agent is the Yishan agent in this process: the providers and model runtime
// every session shares, and the open sessions, at most one per id.
type Agent struct {
	opts      Options
	providers *provider.Service
	resources resource.Finder
	history   history.Store
	mcp       mcpservers.Deps

	mu       sync.Mutex
	closed   bool
	sessions map[string]*session.Session
}

// New creates the agent and its shared model runtime.
func New(ctx context.Context, opts Options) (*Agent, error) {
	if opts.AgentDir == "" {
		return nil, &session.InvalidOptionsError{Field: "AgentDir", Reason: "is required"}
	}
	if opts.SessionsRoot == "" {
		return nil, &session.InvalidOptionsError{Field: "SessionsRoot", Reason: "is required"}
	}
	providers, err := provider.New(ctx, provider.Options{AgentDir: opts.AgentDir, Credentials: opts.Credentials,
		AllowNetwork: opts.AllowModelNetwork, DeviceID: opts.DeviceID})
	if err != nil {
		return nil, err
	}
	return &Agent{
		opts: opts, providers: providers,
		resources: resource.Finder{AgentDir: opts.AgentDir, UserHome: opts.UserHome},
		history:   history.Store{Root: opts.SessionsRoot}, sessions: map[string]*session.Session{},
		mcp: mcpservers.NewDeps(opts.AgentDir, opts.SecretSealer, opts.BuiltinMCP),
	}, nil
}

// Providers is the agent's model providers: models, credentials and sign-ins.
func (a *Agent) Providers() *provider.Service { return a.providers }

// Skills lists the skills a session in cwd loads.
func (a *Agent) Skills(ctx context.Context, cwd string) ([]resource.SkillInfo, error) {
	return a.resources.ListSkills(ctx, cwd)
}

// ListSessions lists cwd's stored sessions, most recent first.
func (a *Agent) ListSessions(cwd string) ([]history.SessionSummary, error) {
	return a.history.List(cwd)
}

// Roles is the catalog of subagent roles: the built-in ones and the user's
// own in the agent home.
func (a *Agent) Roles() role.Catalog { return role.Catalog{UserDir: role.UserDir(a.opts.AgentDir)} }

// ScheduledTranscript returns the transcript of the scheduled run sessionID in
// cwd, or "" when there is none.
func (a *Agent) ScheduledTranscript(cwd, sessionID string) (string, error) {
	return a.history.FindScheduled(cwd, sessionID)
}

// SessionDirFor returns the directory holding cwd's session transcripts.
func (a *Agent) SessionDirFor(cwd string) string { return a.history.DirFor(cwd) }

// Open creates or resumes the session for opts.SessionID; an id already open
// is ErrSessionExists.
func (a *Agent) Open(ctx context.Context, opts session.OpenOptions) (*session.Session, error) {
	if err := session.ValidateOpenOptions(opts); err != nil {
		return nil, err
	}
	if err := a.reserve(opts.SessionID); err != nil {
		return nil, err
	}
	sc := opts.Scope
	sc.SessionID, sc.CWD, sc.Scheduled = opts.SessionID, opts.CWD, sc.Scheduled || opts.Scheduled
	limits := a.openLimits(sc, opts.Child)
	readOnly := opts.Child != nil && opts.Child.ReadOnly
	scoped := func(sc scope.Scope) []extension.InlineExtension { return a.scopedExtensions(sc, limits, readOnly) }
	deps := session.Deps{
		Models:           a.providers.Runtime(),
		AgentDir:         a.opts.AgentDir,
		History:          a.history,
		Resources:        a.resources,
		Extensions:       a.opts.Extensions,
		ScopedExtensions: scoped,
		StopGrace:        a.opts.StopGrace,
		OnStop:           func(stopped *session.Session) { limits.Close(); a.release(stopped) },
		DefaultModel:     a.opts.DefaultModel,
		Shell:            limits.Shell,
	}
	opened, err := session.Open(ctx, deps, opts)
	if err != nil {
		limits.Close()
		a.drop(opts.SessionID)
		return nil, err
	}
	if err := a.commit(opened); err != nil {
		opened.Stop()
		return nil, err
	}
	return opened, nil
}

// Close stops every open session, then releases the model runtime.
func (a *Agent) Close() {
	a.mu.Lock()
	if a.closed {
		a.mu.Unlock()
		return
	}
	a.closed = true
	open := make([]*session.Session, 0, len(a.sessions))
	for _, s := range a.sessions {
		if s != nil { // nil is a reservation whose Open is still building
			open = append(open, s)
		}
	}
	a.mu.Unlock()

	var wg sync.WaitGroup
	for _, s := range open {
		wg.Go(func() { s.Stop() })
	}
	wg.Wait()
	a.providers.Close()
}

// reserve claims id before the session is built, so concurrent opens of the
// same id fail fast instead of both building services.
func (a *Agent) reserve(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.closed {
		return ErrClosed
	}
	if _, exists := a.sessions[id]; exists {
		return ErrSessionExists
	}
	a.sessions[id] = nil
	return nil
}

// commit installs a built session in its reservation. It fails when the
// agent closed meanwhile; the caller then stops the session itself.
func (a *Agent) commit(s *session.Session) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.closed {
		delete(a.sessions, s.ID())
		return ErrClosed
	}
	a.sessions[s.ID()] = s
	return nil
}

// drop removes a reservation whose Open failed.
func (a *Agent) drop(id string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if current, exists := a.sessions[id]; exists && current == nil {
		delete(a.sessions, id)
	}
}

// release unregisters a stopped session; a newer session that took over the
// id is left alone.
func (a *Agent) release(s *session.Session) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if current, exists := a.sessions[s.ID()]; exists && current == s {
		delete(a.sessions, s.ID())
	}
}

// Tools are the services the agent's own tools call.
type Tools struct {
	Tasks      task.Backend
	Workspaces workspacetool.Backend
	// Memory adds the session's memory to the prompt and backs the memory tools.
	Memory memorytool.Backend
	// CodeGraph runs CodeGraph calls; its tools are left out while it is unavailable.
	CodeGraph codegraph.Caller
	// Automations backs the automation tools, which sessions an automation
	// started do not get.
	Automations automationtool.Backend
	// Browser runs the browser tools' requests on the desktop app's tabs.
	Browser browsertool.Backend
	// PullRequests tracks the pull requests sessions register or open.
	PullRequests pullrequest.Backend
}

// scopedExtensions builds one session's extensions: its tools, then the
// caller's own.
func (a *Agent) scopedExtensions(
	sc scope.Scope, limits *sandbox.Session, readOnly bool,
) []extension.InlineExtension {
	var extensions []extension.InlineExtension
	if a.opts.Tools.Tasks != nil {
		extensions = append(extensions, task.Extension(a.opts.Tools.Tasks, sc))
	}
	if a.opts.Tools.Workspaces != nil {
		extensions = append(extensions, workspacetool.Extension(a.opts.Tools.Workspaces, sc))
	}
	if a.opts.Tools.PullRequests != nil {
		extensions = append(extensions, pullrequest.Extension(a.opts.Tools.PullRequests, sc))
	}
	if a.opts.Tools.Memory != nil {
		extensions = append(extensions, memorytool.Extension(a.opts.Tools.Memory, sc))
	}
	if sc.Scheduled {
		extensions = append(extensions, automationtool.Guard())
	} else if a.opts.Tools.Automations != nil {
		extensions = append(extensions, automationtool.Extension(a.opts.Tools.Automations, sc))
	}
	if a.opts.Tools.Browser != nil {
		extensions = append(extensions, browsertool.Extension(a.opts.Tools.Browser, sc))
	}
	if a.opts.Tools.CodeGraph != nil && a.opts.Tools.CodeGraph.Available() {
		extensions = append(extensions, codegraph.Extension(a.opts.Tools.CodeGraph, sc.CWD))
	}
	guard := agentlimits.New(limits, sc, readOnly)
	extensions = append(
		extensions,
		lsp.Extension(a.opts.AgentDir, sc.CWD, guard.CheckWrite),
		webfetch.Extension(guard.CheckDomain),
		mcpservers.Extension(a.mcp, sc),
	)
	if !a.opts.ProviderObserver.Empty() {
		extensions = append(extensions, providerobserver.Extension(a.opts.ProviderObserver))
	}
	if a.opts.ScopedExtensions != nil {
		extensions = append(extensions, a.opts.ScopedExtensions(sc)...)
	}
	// Last, so a call that another extension blocked is not prepared.
	return append(extensions, guard.Extension())
}

// openLimits applies the user's write and network limits to a session working
// in sc. What a subagent does is listed, and shown, in its parent's chat. A
// read-only subagent may write only temporary folders and caches, even when
// the user's write limits are off.
func (a *Agent) openLimits(sc scope.Scope, child *session.Child) *sandbox.Session {
	owner := sandbox.Owner{
		Kind: sandbox.OwnerChat, SessionID: sc.SessionID, WorkspaceID: sc.WorkspaceID, ProjectID: sc.ProjectID,
	}
	if child != nil {
		owner.SessionID = child.ParentID
	}
	if sc.Scheduled {
		owner.Kind, owner.Title = sandbox.OwnerRun, sc.Automation
	}
	workspacePath := sc.WorkspacePath
	if workspacePath == "" {
		workspacePath = sc.CWD
	}
	if child != nil && child.ReadOnly {
		return a.opts.Sandbox.OpenReadOnlySession(owner, workspacePath)
	}
	return a.opts.Sandbox.OpenSession(owner, workspacePath)
}

// InstallBuiltinSkills writes the built-in skills into the agent home, where
// sessions load them after the user's and the project's own. It writes only
// when the daemon's built-in skills changed.
func InstallBuiltinSkills(agentDir string) error {
	return skills.Install(resource.BuiltinSkillsDir(agentDir))
}

// CodeGraph is the CodeGraph caller sessions use: a short-lived `codegraph
// serve --mcp` per call.
func CodeGraph() codegraph.Caller { return codegraph.MCPCaller{} }
