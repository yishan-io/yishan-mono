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
// request, when branch is set. err is the failure that kept it from being
// read.
type refreshPlan struct {
	ws             workspace.Workspace
	branch         string
	headRepository string
	baseRepository string
	err            error
}

// refreshBatch reads the branch lookups of several workspaces of one
// repository in one query; plans[i] owns targets[i].
type refreshBatch struct {
	root          string
	nameWithOwner string
	targets       []github.PullRequestTarget
	plans         []*refreshPlan
}

// refreshWorkspaces refreshes several workspaces together: targets of the
// same repository share a GraphQL query whichever workspace they belong to.
// Each workspace's lookups and each batch get their own time, so one that
// hangs (gh waiting on an unreachable GitHub) fails alone instead of using up
// the time of the workspaces after it.
func (t *Tracker) refreshWorkspaces(workspaces []workspace.Workspace) {
	plans := make([]*refreshPlan, 0, len(workspaces))
	for _, ws := range workspaces {
		plans = append(plans, t.planRefreshInTime(ws))
	}
	for _, batch := range batchPlans(plans) {
		t.runBatchInTime(batch)
	}
	for _, plan := range plans {
		t.scheduleAfterRefresh(plan)
	}
}

// planRefreshInTime plans one workspace's refresh within its own job time.
func (t *Tracker) planRefreshInTime(ws workspace.Workspace) *refreshPlan {
	ctx, cancel := t.jobContext()
	defer cancel()
	return t.planRefresh(ctx, ws)
}

// runBatchInTime runs one batch within its own job time.
func (t *Tracker) runBatchInTime(batch *refreshBatch) {
	ctx, cancel := t.jobContext()
	defer cancel()
	t.runBatch(ctx, batch)
}

// planRefresh resolves what a workspace's refresh looks up: its branch and
// the repositories the branch is pushed to and merged into.
func (t *Tracker) planRefresh(ctx context.Context, ws workspace.Workspace) *refreshPlan {
	plan := &refreshPlan{ws: ws}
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

// batchPlans groups the plans' branch lookups by repository, at most
// maxBatchTargets per batch.
func batchPlans(plans []*refreshPlan) []*refreshBatch {
	batches := make([]*refreshBatch, 0)
	open := make(map[string]*refreshBatch)
	for _, plan := range plans {
		if plan.branch == "" {
			continue
		}
		repository := strings.ToLower(plan.baseRepository)
		batch := open[repository]
		if batch == nil || len(batch.targets) >= maxBatchTargets {
			batch = &refreshBatch{root: plan.ws.Path, nameWithOwner: plan.baseRepository}
			open[repository] = batch
			batches = append(batches, batch)
		}
		batch.targets = append(batch.targets,
			github.PullRequestTarget{Branch: plan.branch, HeadRepository: plan.headRepository})
		batch.plans = append(batch.plans, plan)
	}
	return batches
}

// runBatch reads one batch and applies each result to its workspace; a
// failure is kept on every plan the batch served.
func (t *Tracker) runBatch(ctx context.Context, batch *refreshBatch) {
	details, err := t.detailsResolver(ctx, github.PullRequestQuery{
		Root: batch.root, NameWithOwner: batch.nameWithOwner, Targets: batch.targets,
	})
	for index, plan := range batch.plans {
		if err != nil {
			plan.keep(t.handlePullRequestLookupError(plan.ws, plan.branch, err))
			continue
		}
		t.applyPullRequestLookup(plan.ws, plan.branch, details.PullRequests[index])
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
