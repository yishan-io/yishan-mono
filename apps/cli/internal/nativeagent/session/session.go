// Package session is one open Yishan agent session: its run (prompt, steer,
// abort, compaction), state, transcript, events and two-step stop. Sessions
// are opened through nativeagent.Agent, which keeps one per id.
package session

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Pi-in-Go/PiG/ai"
	"github.com/Pi-in-Go/PiG/coding"
	"github.com/Pi-in-Go/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/ext/ask"
	"yishan/apps/cli/internal/nativeagent/history"
	"yishan/apps/cli/internal/nativeagent/prompt"
	"yishan/apps/cli/internal/nativeagent/resource"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/ui"
)

// ModelRef names a model as provider plus model id.
type ModelRef struct {
	Provider string
	ID       string
}

// IsZero reports whether no model was chosen.
func (r ModelRef) IsZero() bool { return r.Provider == "" && r.ID == "" }

// Deps are what sessions are built from; the Agent supplies them.
type Deps struct {
	// Models is the model runtime every session shares.
	Models *coding.ModelRuntime
	// AgentDir holds the agent's settings.
	AgentDir string
	// History places the session's transcript.
	History history.Store
	// Resources finds the skills the session loads.
	Resources resource.Finder
	// Extensions are native extensions bound to every session.
	Extensions []extension.InlineExtension
	// ScopedExtensions builds native extensions for one session from its scope.
	ScopedExtensions func(scope.Scope) []extension.InlineExtension
	// StopGrace is how long Stop waits for a run to settle; zero is
	// DefaultStopGrace.
	StopGrace time.Duration
	// OnStop runs once, after the session stopped.
	OnStop func(*Session)
	// DefaultModel is the model a new session starts with when OpenOptions
	// chooses none; nil, or a zero or unusable model, leaves the choice to
	// the agent settings.
	DefaultModel func() ModelRef
	// Shell returns the program that runs bash commands in place of the
	// shell in the agent settings, which is empty for bash; nil changes
	// nothing.
	Shell func(shell string) string
}

// OpenOptions configures Open.
type OpenOptions struct {
	// SessionID is the caller-owned id. An existing transcript with this id in
	// the cwd's session directory is resumed; otherwise a new one is created.
	SessionID string
	// CWD is the working directory the agent operates in.
	CWD string
	// Model selects the model. Zero restores the transcript's model, or
	// starts a new session with Deps.DefaultModel.
	Model ModelRef
	// ThinkingLevel overrides the restored or configured reasoning effort; the
	// model's capabilities may clamp it. Empty keeps the default.
	ThinkingLevel string
	// NoBuiltinTools leaves out read/bash/edit/write and the other built-ins.
	NoBuiltinTools bool
	// Tools is an allowlist of tool names, built-in and extension ones alike;
	// nil keeps the default selection. A listed built-in that is off by default
	// (grep, find, ls) is turned on.
	Tools []string
	// Scope is where the session works, for the tools that act on it.
	Scope scope.Scope
	// UI delivers the session's questions and notices to the user. Without it
	// the session has no ask_user tool and SDK dialogs answer nothing.
	UI ui.Port
	// Child makes the session a subagent; nil opens a main session.
	Child *Child
	// Scheduled marks a main session that runs a scheduled job: its
	// transcript lives apart from the cwd's sessions, out of their list.
	Scheduled bool
	// SelfExtensions builds native extensions that act on the session itself,
	// such as delegating from it. It is called while the session is built: an
	// extension may keep the session but must not use it before a tool runs.
	SelfExtensions func(*Session) []extension.InlineExtension
}

// Child describes a subagent: a session another session delegated a task to.
// Its transcript lives under its parent's, it loads no skills, it never gets
// the Agent tool, and its system prompt carries its role.
type Child struct {
	// ParentID and ParentCWD name the parent session. The parent's cwd places
	// the transcript, so a child may work in another directory.
	ParentID  string
	ParentCWD string
	// Role names the child's role; Prompt holds the role's instructions.
	Role   string
	Prompt string
	// ReadOnly is whether the role declares read access: the child may not
	// change files, whatever its tools.
	ReadOnly bool
}

// Session is one open agent session plus the per-cwd services it owns.
type Session struct {
	id       string
	deps     Deps
	child    *Child
	scope    scope.Scope
	inner    *coding.Session
	services *coding.AgentSessionServices
	// systemPrompt is the prompt of the last turn; nil before the first one.
	systemPrompt atomic.Pointer[string]

	// runCtx bounds every run the session starts; Stop cancels it.
	runCtx    context.Context
	cancelRun context.CancelFunc

	stopOnce   sync.Once
	stopResult StopResult
	stopping   atomic.Bool
	closed     atomic.Bool
	// detached is set when Stop gave up on a run that ignored cancellation:
	// whatever that run produces later is dropped.
	detached atomic.Bool
	failure  atomic.Pointer[PanicError]
}

// Open creates or resumes the session for opts.SessionID. It does not check
// whether that session is already open; the Agent does.
func Open(ctx context.Context, deps Deps, opts OpenOptions) (*Session, error) {
	if err := ValidateOpenOptions(opts); err != nil {
		return nil, err
	}
	if deps.StopGrace <= 0 {
		deps.StopGrace = DefaultStopGrace
	}
	return build(ctx, deps, opts)
}

// ValidateOpenOptions reports a missing or malformed option.
func ValidateOpenOptions(opts OpenOptions) error {
	if strings.TrimSpace(opts.SessionID) == "" {
		return &InvalidOptionsError{Field: "SessionID", Reason: "is required"}
	}
	if strings.ContainsAny(opts.SessionID, `/\`) {
		return &InvalidOptionsError{Field: "SessionID", Reason: "must not contain path separators"}
	}
	if strings.TrimSpace(opts.CWD) == "" {
		return &InvalidOptionsError{Field: "CWD", Reason: "is required"}
	}
	if (opts.Model.Provider == "") != (opts.Model.ID == "") {
		return &InvalidOptionsError{Field: "Model", Reason: "needs both provider and id"}
	}
	if opts.Scheduled && opts.Child != nil {
		return &InvalidOptionsError{Field: "Scheduled", Reason: "is for main sessions, not subagents"}
	}
	return validateChild(opts.Child)
}

func validateChild(child *Child) error {
	switch {
	case child == nil:
		return nil
	case strings.TrimSpace(child.ParentID) == "" || strings.ContainsAny(child.ParentID, `/\`):
		return &InvalidOptionsError{Field: "Child.ParentID", Reason: "is required and must not contain path separators"}
	case strings.TrimSpace(child.ParentCWD) == "":
		return &InvalidOptionsError{Field: "Child.ParentCWD", Reason: "is required"}
	case strings.TrimSpace(child.Role) == "":
		return &InvalidOptionsError{Field: "Child.Role", Reason: "is required"}
	}
	return nil
}

func build(ctx context.Context, deps Deps, opts OpenOptions) (session *Session, err error) {
	defer recoverInto(&err, "open")
	self := &Session{id: opts.SessionID, deps: deps, child: opts.Child, scope: sessionScope(opts)}
	services, err := createServices(deps, opts, sessionExtensions(deps, opts, self))
	if err != nil {
		return nil, err
	}
	defer func() {
		if err != nil {
			services.Close()
		}
	}()
	inner, err := createSession(deps, services, opts)
	if err != nil {
		return nil, err
	}
	if err := inner.BindExtensions(
		ctx,
		coding.ExtensionBindings{UIContext: uiContextFor(opts.UI), Mode: extension.ModeRPC},
	); err != nil {
		_ = inner.Close() // the bind error is the one worth reporting
		return nil, fmt.Errorf("bind extensions: %w", err)
	}
	self.inner, self.services = inner, services
	self.runCtx, self.cancelRun = context.WithCancel(context.Background())
	return self, nil
}

// sessionExtensions returns the native extensions bound to one session:
// ask_user when the session has a UI, the agent's own, those built for the
// session's scope and for the session itself, and last the system prompt,
// which renders the sections the others add before each run.
func sessionExtensions(deps Deps, opts OpenOptions, self *Session) []extension.InlineExtension {
	var extensions []extension.InlineExtension
	if opts.UI != nil {
		extensions = append(extensions, ask.Extension(opts.UI))
	}
	extensions = append(extensions, deps.Extensions...)
	if deps.ScopedExtensions != nil {
		extensions = append(extensions, deps.ScopedExtensions(sessionScope(opts))...)
	}
	if opts.SelfExtensions != nil {
		extensions = append(extensions, opts.SelfExtensions(self)...)
	}
	return append(extensions, prompt.Extension(promptRole(opts.Child), func(rendered string) {
		self.systemPrompt.Store(&rendered)
	}))
}

// sessionScope is where the session works: its scope, in its cwd, with its
// tool allowlist. A scheduled session's scope is marked so, and its
// subagents inherit it.
func sessionScope(opts OpenOptions) scope.Scope {
	sc := opts.Scope
	sc.CWD = opts.CWD
	sc.SessionID = opts.SessionID
	sc.Scheduled = sc.Scheduled || opts.Scheduled
	sc.Subagent = opts.Child != nil
	sc.Tools = opts.Tools
	return sc
}

// promptRole is the role the system prompt renders; nil for a main session.
func promptRole(child *Child) *prompt.Role {
	if child == nil {
		return nil
	}
	return &prompt.Role{Name: child.Role, Prompt: child.Prompt}
}

// skillPaths lists the skill directories the session loads. A subagent loads
// none: the built-in skills are the user's task workflow, and the role is the
// method a subagent follows.
func skillPaths(deps Deps, opts OpenOptions) []string {
	if opts.Child != nil {
		return nil
	}
	return deps.Resources.SkillPaths(opts.CWD)
}

func createServices(
	deps Deps,
	opts OpenOptions,
	extensions []extension.InlineExtension,
) (*coding.AgentSessionServices, error) {
	services, err := coding.CreateAgentSessionServices(coding.CreateAgentSessionServicesOptions{
		CWD:          opts.CWD,
		AgentDir:     deps.AgentDir,
		ModelRuntime: deps.Models,
		ResourceLoaderOptions: &coding.DefaultResourceLoaderOptions{
			// Resources are discovered by Yishan and passed in explicitly; none
			// of PiG's own file discovery applies. The system prompt is rendered
			// by package prompt, so SYSTEM.md and APPEND_SYSTEM.md are ignored.
			NoExtensions:         true,
			NoSkills:             true,
			AdditionalSkillPaths: skillPaths(deps, opts),
			NoPromptTemplates:    true,
			NoThemes:             true,
			SystemPrompt:         new(prompt.BasePrompt()),
			AppendSystemPrompt:   []string{},
			ExtensionFactories:   extensions,
		},
	})
	if err != nil {
		return nil, fmt.Errorf("create session services: %w", err)
	}
	if err := replaceShell(services, deps.Shell); err != nil {
		services.Close()
		return nil, err
	}
	return services, nil
}

// replaceShell sets the session's shell. The bash tool copies the settings
// when the session is created: a shell set later is ignored, and one set here
// stays for good.
func replaceShell(services *coding.AgentSessionServices, replace func(string) string) error {
	if replace == nil {
		return nil
	}
	configured, err := services.SettingsManager().GetShellPath()
	if err != nil {
		return fmt.Errorf("read the shell in the agent settings: %w", err)
	}
	if shell := replace(configured); shell != configured {
		services.SettingsManager().ApplyOverrides(coding.Settings{ShellPath: shell})
	}
	return nil
}

func createSession(deps Deps, services *coding.AgentSessionServices, opts OpenOptions) (*coding.Session, error) {
	manager, resumed, err := sessionManager(deps, services, opts)
	if err != nil {
		return nil, err
	}
	create := coding.CreateAgentSessionFromServicesOptions{
		Services:       services,
		SessionManager: manager,
		ThinkingLevel:  ai.ModelThinkingLevel(opts.ThinkingLevel),
	}
	if opts.NoBuiltinTools {
		create.NoTools = "builtin"
	}
	if opts.Tools != nil {
		create.Tools = opts.Tools
	}
	if opts.Child != nil {
		// Subagents do not delegate further (one level deep).
		create.ExcludeTools = []string{prompt.AgentToolName}
	}
	if !opts.Model.IsZero() {
		if create.Model, err = buildModel(opts.Model, services); err != nil {
			return nil, &ModelNotFoundError{Ref: opts.Model, Err: err}
		}
	} else if !resumed {
		create.Model = defaultModel(deps, services)
	}
	created, err := coding.CreateAgentSessionFromServices(create)
	if err != nil {
		return nil, fmt.Errorf("create session: %w", err)
	}
	return created.Session, nil
}

// sessionManager opens the session's transcript; resumed says whether it
// existed.
func sessionManager(
	deps Deps,
	services *coding.AgentSessionServices,
	opts OpenOptions,
) (_ *coding.SessionManager, resumed bool, _ error) {
	dir, existing, err := transcriptLocation(deps.History, opts)
	if err != nil {
		return nil, false, err
	}
	manager, err := coding.SessionManagerFor(
		services,
		coding.SessionStartOptions{SessionDir: dir, SessionID: opts.SessionID, ResumePath: existing},
	)
	if err != nil {
		return nil, false, fmt.Errorf("open session log: %w", err)
	}
	return manager, existing != "", nil
}

// transcriptLocation is the directory of the session's transcript and the
// transcript to resume, if there is one.
func transcriptLocation(store history.Store, opts OpenOptions) (dir, existing string, err error) {
	if child := opts.Child; child != nil {
		existing, err = store.FindChild(child.ParentCWD, child.ParentID, opts.SessionID)
		return store.ChildDir(child.ParentCWD, child.ParentID), existing, err
	}
	if opts.Scheduled {
		existing, err = store.FindScheduled(opts.CWD, opts.SessionID)
		return store.ScheduledDir(opts.CWD), existing, err
	}
	existing, err = store.FindTranscript(opts.CWD, opts.SessionID)
	return store.DirFor(opts.CWD), existing, err
}

// Child describes the subagent this session is; nil for a main session.
func (s *Session) Child() *Child {
	if s.child == nil {
		return nil
	}
	child := *s.child
	return &child
}

// Scope is where the session works.
func (s *Session) Scope() scope.Scope { return s.scope }

// ID returns the caller-owned session id.
func (s *Session) ID() string { return s.id }

// Path returns the transcript file path. The file appears with the first
// user or assistant message.
func (s *Session) Path() string { return s.inner.Path() }

// closeResources releases the session in the order the SDK requires:
// session_shutdown (which Session.Close does not emit by itself), then the
// session, then the services it owns.
func (s *Session) closeResources() {
	s.closed.Store(true)
	s.cancelRun()
	if err := guard("shutdown", func() error { s.inner.EmitSessionShutdown("quit"); return nil }); err != nil {
		s.failure.CompareAndSwap(nil, asPanic(err))
	}
	_ = guard("close", s.inner.Close) // nothing to recover from a failed close
	s.services.Close()
}

func (s *Session) checkOpen() error {
	if s.stopping.Load() || s.closed.Load() {
		return ErrSessionClosed
	}
	if failure := s.failure.Load(); failure != nil {
		return failure
	}
	return nil
}
