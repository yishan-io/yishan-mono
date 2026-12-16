package delegation

import (
	"context"
	"errors"
	"fmt"
	"sync"

	"github.com/google/uuid"

	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/nativeagent/ui"
)

var (
	// ErrClosed is returned by Start after Shutdown.
	ErrClosed = errors.New("ys delegation: closed")
	// ErrRunNotFound is returned by Stop for a run that is not running.
	ErrRunNotFound = errors.New("ys delegation: run not found")
	// ErrForkUnsupported is returned by Start for a role with context: fork,
	// which is not supported yet.
	ErrForkUnsupported = errors.New("ys delegation: context: fork is not supported yet")
)

// Opener opens a run's child session.
type Opener interface {
	OpenChild(ctx context.Context, opts session.OpenOptions, run Start) (*session.Session, error)
}

// AgentOpener opens children with an agent and nothing else.
type AgentOpener struct {
	Agent interface {
		Open(ctx context.Context, opts session.OpenOptions) (*session.Session, error)
	}
}

// OpenChild opens the child.
func (o AgentOpener) OpenChild(ctx context.Context, opts session.OpenOptions, _ Start) (*session.Session, error) {
	return o.Agent.Open(ctx, opts)
}

// Roles are the roles runs take: Get finds the usable role of a name, List
// all of them for the Agent tool's description.
type Roles interface {
	Get(name string) (role.Role, error)
	List() (role.Listing, error)
}

// RunChange is a run going into the queue, starting work or finishing; Result
// is set when it finished.
type RunChange struct {
	Start
	ParentSessionID string
	Status          Status
	Result          *Result
}

// Deps are what a Runner runs subagents with.
type Deps struct {
	Sessions  Opener
	Roles     Roles
	Scheduler *Scheduler
	// OnChange receives every run's changes, in order per run. It must be
	// quick and must not call back into the Runner. Nil drops them.
	OnChange func(RunChange)
	// AskVia is where a run's child asks the user, for a request that names
	// no UI of its own: the one place questions are routed. Nil, or a nil
	// port, leaves the child unable to ask.
	AskVia func(parentID string, start Start) ui.Port
}

// Request asks for a run.
type Request struct {
	// Parent is the open session delegating; the run's records go into its
	// transcript, and its model and reasoning level are the child's defaults.
	Parent *session.Session
	// CWD is where the child works; Dir is the directory runs share for
	// scheduling (normally the workspace root), CWD when empty.
	CWD, Dir    string
	WorkspaceID string
	Scope       scope.Scope
	// UI receives the child's questions; nil leaves the child unable to ask.
	UI ui.Port
	// Role is the run's role; for a continuation it may be empty, and must
	// otherwise name the role of the run continued.
	Role       string
	Prompt     string
	Background bool
	// Continue is a finished run of the parent whose child session takes this
	// run's task, keeping its context; empty opens a new child.
	Continue string
	// ToolCallID is the parent's Agent tool call; empty for a follow-up task the user gave.
	ToolCallID string
}

// Runner runs subagents: it queues each run with the Scheduler, opens the
// child session, sends the task, waits for the end within the role's limits,
// records the run in the parent's transcript and closes the child.
type Runner struct {
	deps Deps

	mu     sync.Mutex
	closed bool
	runs   map[string]*activeRun
}

// NewRunner creates a Runner; a nil Scheduler gets a default one.
func NewRunner(deps Deps) *Runner {
	if deps.Scheduler == nil {
		deps.Scheduler = NewScheduler(DefaultReadLimit)
	}
	return &Runner{deps: deps, runs: map[string]*activeRun{}}
}

// Handle is a started run.
type Handle struct {
	runner *Runner
	run    *activeRun
}

// RunID identifies the run.
func (h *Handle) RunID() string { return h.run.start.RunID }

// ChildSessionID is the child session the run works in.
func (h *Handle) ChildSessionID() string { return h.run.start.ChildSessionID }

// Wait blocks until the run ends. When ctx ends first (the parent aborted the
// turn that waits for it) the run is stopped with cause parent_aborted.
func (h *Handle) Wait(ctx context.Context) Result {
	select {
	case <-h.run.done:
	case <-ctx.Done():
		h.run.stop(stopCause{cause: CauseParentAborted})
		<-h.run.done
	}
	return h.run.result
}

// Start checks the role, records the run's start in the parent's transcript
// and runs it in the background; Wait on the handle for the result.
func (r *Runner) Start(req Request) (*Handle, error) {
	childID := ""
	if req.Continue != "" {
		previous, err := r.previousRun(context.Background(), req)
		if err != nil {
			return nil, err
		}
		req.Role, childID = previous.Role, previous.ChildSessionID
	}
	found, err := r.deps.Roles.Get(req.Role)
	if err != nil {
		return nil, err
	}
	if found.Context == role.ContextFork {
		return nil, fmt.Errorf("%w: role %s", ErrForkUnsupported, found.Name)
	}
	run := newActiveRun(req, found, childID)
	if run.req.UI == nil && r.deps.AskVia != nil {
		run.req.UI = r.deps.AskVia(req.Parent.ID(), run.start)
	}
	if err := r.register(run); err != nil {
		return nil, err
	}
	if err := RecordStart(req.Parent, run.start); err != nil {
		r.unregister(run)
		return nil, err
	}
	go r.execute(run)
	return &Handle{runner: r, run: run}, nil
}

// Stop ends a run and returns its result. The stop is bounded by the child
// session's stop grace.
func (r *Runner) Stop(runID string, cause Cause) (Result, error) {
	r.mu.Lock()
	run, ok := r.runs[runID]
	r.mu.Unlock()
	if !ok {
		return Result{}, fmt.Errorf("%w: %s", ErrRunNotFound, runID)
	}
	run.stop(stopCause{cause: cause})
	<-run.done
	return run.result, nil
}

// StopParent ends every run of the parent session, as when it closes.
func (r *Runner) StopParent(parentID string, cause Cause) {
	r.stopAll(func(run *activeRun) bool { return run.req.Parent.ID() == parentID }, cause)
}

// Shutdown ends every run and refuses new ones.
func (r *Runner) Shutdown() {
	r.mu.Lock()
	r.closed = true
	r.mu.Unlock()
	r.stopAll(func(*activeRun) bool { return true }, CauseDaemonShutdown)
}

// Running reports whether the run is queued or working now.
func (r *Runner) Running(runID string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	_, ok := r.runs[runID]
	return ok
}

func (r *Runner) stopAll(match func(*activeRun) bool, cause Cause) {
	r.mu.Lock()
	var matched []*activeRun
	for _, run := range r.runs {
		if match(run) {
			matched = append(matched, run)
		}
	}
	r.mu.Unlock()
	var wg sync.WaitGroup
	for _, run := range matched {
		wg.Go(func() {
			run.stop(stopCause{cause: cause})
			<-run.done
		})
	}
	wg.Wait()
}

func (r *Runner) register(run *activeRun) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return ErrClosed
	}
	// One run at a time works in a child: a continuation waits for none.
	for _, other := range r.runs {
		if other.start.ChildSessionID == run.start.ChildSessionID {
			return fmt.Errorf("%w: %s", ErrChildBusy, run.start.ChildSessionID)
		}
	}
	r.runs[run.start.RunID] = run
	return nil
}

func (r *Runner) unregister(run *activeRun) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.runs, run.start.RunID)
}

func (r *Runner) notify(run *activeRun, status Status, result *Result) {
	if r.deps.OnChange != nil {
		r.deps.OnChange(RunChange{
			Start: run.start, ParentSessionID: run.req.Parent.ID(), Status: status, Result: result,
		})
	}
}

// newActiveRun gives the run its id, and its child one unless it continues
// childID, and reads the parent's defaults.
func newActiveRun(req Request, found role.Role, childID string) *activeRun {
	if childID == "" {
		childID = uuid.NewString()
	}
	state := req.Parent.State()
	run := &activeRun{
		req: req, role: found, done: make(chan struct{}),
		parentCWD: state.CWD, parentThinking: state.ThinkingLevel,
		start: Start{
			RunID: uuid.NewString(), ChildSessionID: childID, Role: found.Name, Prompt: req.Prompt,
			Background: req.Background, ToolCallID: req.ToolCallID, CWD: req.CWD, WorkspaceID: req.WorkspaceID,
			Placement: PlacementInline, Relation: RelationOwned,
		},
	}
	if state.Model != nil {
		run.parentModel = session.ModelRef{Provider: state.Model.Provider, ID: state.Model.ID}
	}
	run.ctx, run.cancel = context.WithCancelCause(context.Background())
	return run
}
