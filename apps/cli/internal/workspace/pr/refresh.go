package pr

import (
	"context"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// maxBatchTargets bounds the pull requests one GraphQL query reads, keeping
// each query well under GitHub's node and complexity limits.
const maxBatchTargets = 20

// refreshPlan is what one workspace's refresh reads: its branch's pull
// request (when branch is set) and its registered pull requests. err is the
// first failure that kept part of it from being read.
type refreshPlan struct {
	ws             workspace.Workspace
	branch         string
	headRepository string
	baseRepository string
	registered     []prKey
	err            error
}

// targetOwner says whose result a batch target is: a plan's branch lookup,
// or one of its registered pull requests.
type targetOwner struct {
	plan     *refreshPlan
	isBranch bool
	key      prKey
}

// refreshBatch reads targets of one repository in one query.
type refreshBatch struct {
	root          string
	nameWithOwner string
	targets       []github.PullRequestTarget
	owners        []targetOwner
}

// refreshWorkspaces refreshes several workspaces together: targets of the
// same repository share a GraphQL query whichever workspace they belong to.
func (t *Tracker) refreshWorkspaces(workspaces []workspace.Workspace) {
	ctx, cancel := t.jobContext()
	defer cancel()
	plans := make([]*refreshPlan, 0, len(workspaces))
	for _, ws := range workspaces {
		plans = append(plans, t.planRefresh(ctx, ws))
	}
	for _, batch := range batchPlans(plans) {
		t.runBatch(ctx, batch)
	}
	for _, plan := range plans {
		t.scheduleAfterRefresh(plan)
	}
}

// planRefresh resolves a workspace's branch lookup (git only) and lists its
// registered pull requests still worth reading.
func (t *Tracker) planRefresh(ctx context.Context, ws workspace.Workspace) *refreshPlan {
	plan := &refreshPlan{ws: ws, registered: t.registeredToRead(ws)}
	t.mu.Lock()
	_, isBranchTracked := t.active[ws.ID]
	t.mu.Unlock()
	if !isBranchTracked {
		return plan
	}
	// Probes watch what this refresh looks up; nothing until it gets there.
	t.recordLookup(ws.ID, "", "")
	branch, ok, err := t.resolveRefreshBranch(ctx, ws)
	if err != nil || !ok {
		plan.err = err
		return plan
	}
	headRepository, ok, err := t.resolveHeadRepository(ctx, ws, branch)
	if err != nil || !ok {
		plan.err = err
		return plan
	}
	baseRepository, err := t.baseRepository(ctx, ws.Path)
	if err != nil {
		plan.err = t.handlePullRequestLookupError(ws, branch, err)
		return plan
	}
	t.recordLookup(ws.ID, branch, headRepository)
	plan.branch, plan.headRepository, plan.baseRepository = branch, headRepository, baseRepository
	return plan
}

// batchPlans groups the plans' targets by repository, at most
// maxBatchTargets per batch.
func batchPlans(plans []*refreshPlan) []*refreshBatch {
	batches := make([]*refreshBatch, 0)
	open := make(map[string]*refreshBatch)
	add := func(root string, nameWithOwner string, target github.PullRequestTarget, owner targetOwner) {
		repository := strings.ToLower(nameWithOwner)
		batch := open[repository]
		if batch == nil || len(batch.targets) >= maxBatchTargets {
			batch = &refreshBatch{root: root, nameWithOwner: nameWithOwner}
			open[repository] = batch
			batches = append(batches, batch)
		}
		batch.targets = append(batch.targets, target)
		batch.owners = append(batch.owners, owner)
	}
	for _, plan := range plans {
		if plan.branch != "" {
			target := github.PullRequestTarget{Branch: plan.branch, HeadRepository: plan.headRepository}
			add(plan.ws.Path, plan.baseRepository, target, targetOwner{plan: plan, isBranch: true})
		}
		for _, key := range plan.registered {
			target := github.PullRequestTarget{Number: key.number}
			add(plan.ws.Path, key.nameWithOwner, target, targetOwner{plan: plan, key: key})
		}
	}
	return batches
}

// runBatch reads one batch and applies each result to its workspace; a
// failure is kept on every plan the batch served.
func (t *Tracker) runBatch(ctx context.Context, batch *refreshBatch) {
	details, err := t.detailsResolver(ctx, github.PullRequestQuery{
		Root: batch.root, NameWithOwner: batch.nameWithOwner, Targets: batch.targets,
	})
	for index, owner := range batch.owners {
		switch {
		case err != nil && owner.isBranch:
			owner.plan.keep(t.handlePullRequestLookupError(owner.plan.ws, owner.plan.branch, err))
		case err != nil:
			owner.plan.keep(err)
		case owner.isBranch:
			t.applyPullRequestLookup(owner.plan.ws, owner.plan.branch, details.PullRequests[index])
		default:
			t.applyRegisteredLookup(owner.plan.ws, owner.key, details.PullRequests[index])
		}
	}
	if err == nil {
		log.Debug().Str("repository", batch.nameWithOwner).Int("targets", len(batch.targets)).
			Int("cost", details.Cost).Int("remaining", details.RateLimit.Remaining).Msg("pull request batch read")
	}
}

func (plan *refreshPlan) keep(err error) {
	if plan.err == nil {
		plan.err = err
	}
}

// registeredToRead lists a workspace's registered pull requests to refresh,
// untracking those finished longer than finishedRetention ago.
func (t *Tracker) registeredToRead(ws workspace.Workspace) []prKey {
	now := t.now()
	t.mu.Lock()
	keys := make([]prKey, 0, len(t.registered[ws.ID]))
	expired := make([]workspace.TrackedPullRequest, 0)
	for key, registered := range t.registered[ws.ID] {
		if !registered.finishedAt.IsZero() && now.Sub(registered.finishedAt) >= finishedRetention {
			delete(t.registered[ws.ID], key)
			expired = append(expired, registered.entry)
			continue
		}
		if registered.finishedAt.IsZero() {
			keys = append(keys, key)
		}
	}
	t.mu.Unlock()
	for _, entry := range expired {
		t.untrack(ws, entry)
	}
	return keys
}
