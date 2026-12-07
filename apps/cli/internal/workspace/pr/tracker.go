package pr

import (
	"context"
	"sync"
	"time"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"

	"github.com/rs/zerolog/log"
)

// GitHub is the tracker's access to GitHub. *github.Client implements it
// through the gh CLI; another implementation (for example token-based HTTP)
// can replace gh without changing the tracker.
type GitHub interface {
	// PullRequestDetails reads several pull requests of one repository at once.
	PullRequestDetails(ctx context.Context, query github.PullRequestQuery) (github.PullRequestDetails, error)
	// RepositoryNameWithOwner returns the repository gh resolves for root.
	RepositoryNameWithOwner(ctx context.Context, root string) (string, error)
	// Probe makes a conditional request for a REST path from root and reports
	// whether the resource changed since the last probe of the same path.
	Probe(ctx context.Context, root string, path string) (github.ProbeResult, error)
	// ForgetProbe drops what Probe remembers about a path no longer probed.
	ForgetProbe(root string, path string)
	// PullRequestFeedback reads a pull request's unresolved review threads and
	// requested changes.
	PullRequestFeedback(
		ctx context.Context, root string, nameWithOwner string, number int,
	) (github.PullRequestFeedback, error)
	// JobLog reads the end of a GitHub Actions job's log.
	JobLog(ctx context.Context, root string, nameWithOwner string, jobID int64) (string, error)
}

// Tracker owns the pull-request polling lifecycle: the poll loop, the
// active-tracking set, and refresh coordination (one in-flight refresh per
// workspace). Git queries go through the resolver hooks wired in New (git
// provider seam), PR state transitions live in resolve.go, comparison logic
// in compare.go, persistence hooks in persist.go, and event types in
// events.go.
type Tracker struct {
	mu           sync.Mutex
	gits         *git.Client
	pullRequests GitHub
	instances    *instance.Registry
	// active maps workspaceID → Workspace for all workspaces currently being
	// tracked. Storing the full Workspace avoids calling registry.List() on
	// every poll tick and filtering by active map membership.
	active   map[string]workspace.Workspace
	inFlight map[string]bool
	// watches holds the probe schedule of each tracked workspace (schedule.go).
	watches map[string]*watch
	// opened holds, per workspace, the pull request an agent said it opened,
	// until a refresh finds it on the branch (opened.go); baseRepositories
	// caches the repository gh resolves per root.
	opened           map[string]openedPR
	baseRepositories map[string]string
	// jobLogs holds the failed jobs' logs read for each workspace's pull
	// request (job_logs.go); autoFixes the run of automatic fixes of each
	// (autofix.go).
	jobLogs     map[string]*headJobLogs
	autoFixes   map[string]*autoFixState
	autoFixDeps AutoFixDeps
	started     bool
	// ctx ends with Stop and cancels running gh calls; jobs counts the probes
	// and refreshes running in the background, at most cap(jobSlots) at once.
	ctx                  context.Context
	cancel               context.CancelFunc
	jobs                 sync.WaitGroup
	jobSlots             chan struct{}
	now                  func() time.Time
	onPullRequestUpdated func(UpdatedEvent)
	persistPR            func(context.Context, string, *workspace.PullRequest) error
	resolvePR            func(context.Context, string, *workspace.PullRequest) error
	onStatusChanged      func(StatusChangedEvent)
	inspectResolver      func(context.Context, string) (git.InspectResult, error)
	branchResolver       func(context.Context, string) (string, error)
	targetResolver       func(context.Context, string, string) (git.PushTarget, error)
	detailsResolver      func(context.Context, github.PullRequestQuery) (github.PullRequestDetails, error)
	repositoryResolver   func(context.Context, string) (string, error)
}

// TrackerDeps wires the tracker. Instances provides open-instance lookup and
// PR state writes; Git reads branches and GitHub reads pull requests; persistPR/resolvePR are the
// durable PR persistence hooks (SQLite-backed, owned by the composition root).
type TrackerDeps struct {
	Instances            *instance.Registry
	Git                  *git.Client
	GitHub               GitHub
	PersistPR            func(context.Context, string, *workspace.PullRequest) error
	ResolvePR            func(context.Context, string, *workspace.PullRequest) error
	OnPullRequestUpdated func(UpdatedEvent)
	OnStatusChanged      func(StatusChangedEvent)
	// AutoFix hands the failed checks of an agent's pull request to that
	// agent; nil turns automatic fixing off. AutoFixEnabled says whether the
	// user wants it; OnAutoFix reports each one.
	AutoFix         func(context.Context, AutoFix) (AutoFixOutcome, error)
	AutoFixEnabled  func() bool
	OnAutoFix       func(AutoFixEvent)
	InspectResolver func(context.Context, string) (git.InspectResult, error)
}

func New(deps TrackerDeps) *Tracker {
	ctx, cancel := context.WithCancel(context.Background())
	tracker := &Tracker{
		gits:                 deps.Git,
		pullRequests:         deps.GitHub,
		instances:            deps.Instances,
		active:               make(map[string]workspace.Workspace),
		inFlight:             make(map[string]bool),
		watches:              make(map[string]*watch),
		opened:               make(map[string]openedPR),
		jobLogs:              make(map[string]*headJobLogs),
		autoFixes:            make(map[string]*autoFixState),
		baseRepositories:     make(map[string]string),
		onStatusChanged:      deps.OnStatusChanged,
		ctx:                  ctx,
		cancel:               cancel,
		jobSlots:             make(chan struct{}, maxConcurrentJobs),
		now:                  time.Now,
		onPullRequestUpdated: deps.OnPullRequestUpdated,
		persistPR:            deps.PersistPR,
		resolvePR:            deps.ResolvePR,
	}
	tracker.branchResolver = func(ctx context.Context, root string) (string, error) {
		if _, ok := tracker.instances.GetByPath(root); !ok {
			return "", apperror.New(apperror.NotFound, "workspace not found")
		}
		return tracker.gits.CurrentBranch(ctx, root)
	}
	tracker.inspectResolver = deps.InspectResolver
	if tracker.inspectResolver == nil {
		tracker.inspectResolver = func(ctx context.Context, root string) (git.InspectResult, error) {
			return tracker.gits.Inspect(ctx, root)
		}
	}
	tracker.targetResolver = func(ctx context.Context, root string, branch string) (git.PushTarget, error) {
		return tracker.gits.BranchPushTarget(ctx, root, branch)
	}
	tracker.detailsResolver = func(
		ctx context.Context, query github.PullRequestQuery,
	) (github.PullRequestDetails, error) {
		return tracker.pullRequests.PullRequestDetails(ctx, query)
	}
	tracker.repositoryResolver = func(ctx context.Context, root string) (string, error) {
		return tracker.pullRequests.RepositoryNameWithOwner(ctx, root)
	}
	return tracker
}

// EnsureTracked starts the schedule loop on first use and marks a workspace
// for continuous PR observation; refreshImmediately starts a refresh now.
// Unsupported workspaces (non-git, no remote, unsupported provider) are
// rejected by the eligibility gate.
func (t *Tracker) EnsureTracked(worktreePath string, refreshImmediately bool) {
	if worktreePath == "" {
		return
	}

	ws, ok := t.instances.GetByPath(worktreePath)
	if !ok {
		return
	}

	if !t.shouldTrackWorkspacePullRequest(ws) {
		t.setWorkspacePullRequest(ws, nil, false)
		return
	}

	t.mu.Lock()
	if !t.started {
		t.started = true
		t.jobs.Add(1)
		go func() {
			defer t.jobs.Done()
			t.scheduleLoop()
		}()
	}
	t.active[ws.ID] = ws
	t.mu.Unlock()

	if refreshImmediately {
		t.startJob([]workspace.Workspace{ws}, t.refreshWorkspaces)
	}
}

// NotifyGitChanged speeds probing up after a commit, push or branch switch
// in a workspace, and refreshes it on the next tick. Bursts of git changes
// collapse into one refresh.
func (t *Tracker) NotifyGitChanged(worktreePath string) {
	ws, ok := t.instances.GetByPath(worktreePath)
	if !ok {
		return
	}
	t.speedUp(ws.ID)
}

// StopTracking removes a workspace from the active-tracking set.
func (t *Tracker) StopTracking(workspaceID string) {
	t.mu.Lock()
	ws := t.active[workspaceID]
	w := t.watches[workspaceID]
	delete(t.active, workspaceID)
	delete(t.watches, workspaceID)
	delete(t.jobLogs, workspaceID)
	delete(t.autoFixes, workspaceID)
	t.mu.Unlock()
	if w != nil && t.pullRequests != nil {
		for _, path := range w.probePaths {
			t.pullRequests.ForgetProbe(ws.Path, path)
		}
	}
}

// Stop ends the schedule loop, cancels running gh calls and waits for the
// background jobs. It is safe to call multiple times.
func (t *Tracker) Stop() {
	t.cancel()
	t.jobs.Wait()
}

// RefreshByPath refreshes one tracked workspace's pull request now, outside
// its schedule, and returns when the refresh is done.
func (t *Tracker) RefreshByPath(worktreePath string) {
	ws, ok := t.instances.GetByPath(worktreePath)
	if !ok {
		log.Warn().Str("path", worktreePath).Msg("workspace PR refresh skipped because workspace path is not open")
		return
	}

	t.mu.Lock()
	_, tracked := t.active[ws.ID]
	t.mu.Unlock()
	if !tracked {
		log.Debug().
			Str("workspaceId", ws.ID).
			Str("path", ws.Path).
			Msg("workspace PR refresh skipped because workspace is no longer active")
		return
	}

	if !t.beginRefresh(ws.ID) {
		log.Debug().
			Str("workspaceId", ws.ID).
			Str("path", ws.Path).
			Msg("workspace PR refresh skipped because another refresh is already running")
		return
	}
	defer t.endRefresh(ws.ID)
	t.refreshAndSchedule(ws)
}

// beginRefresh marks a workspace refresh as in-flight, returning false when
// another refresh for the same workspace is already running.
func (t *Tracker) beginRefresh(workspaceID string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.inFlight[workspaceID] {
		return false
	}
	t.inFlight[workspaceID] = true
	return true
}

func (t *Tracker) endRefresh(workspaceID string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.inFlight, workspaceID)
}
