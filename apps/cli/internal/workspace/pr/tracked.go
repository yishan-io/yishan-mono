package pr

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"time"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// finishedRetention is how long a merged or closed registered pull request
// stays tracked, so the user sees how it ended, before it is untracked.
const finishedRetention = 72 * time.Hour

// prKey names a pull request: its repository ("owner/name", lower-cased) and
// number.
type prKey struct {
	nameWithOwner string
	number        int
}

func keyOf(nameWithOwner string, number int) prKey {
	return prKey{nameWithOwner: strings.ToLower(nameWithOwner), number: number}
}

// registeredPR is a pull request an agent or the user registered on a
// workspace. finishedAt is when it was first seen merged or closed.
type registeredPR struct {
	entry      workspace.TrackedPullRequest
	finishedAt time.Time
}

// WatchRequest registers a pull request on a workspace. Reference is a pull
// request URL, "owner/name#123", or a number ("123" or "#123") in the
// repository gh resolves for the workspace.
type WatchRequest struct {
	WorkspaceID     string
	Reference       string
	Source          workspace.PullRequestSource
	OriginTabID     string
	OriginSessionID string
}

// Watch reads a pull request and tracks it on a workspace until it has been
// merged or closed for finishedRetention, or Unwatch. Registering a pull
// request again keeps its first source and origin.
func (t *Tracker) Watch(ctx context.Context, req WatchRequest) (workspace.TrackedPullRequest, error) {
	ws, ok := t.instances.Get(req.WorkspaceID)
	if !ok {
		return workspace.TrackedPullRequest{}, apperror.New(apperror.NotFound, "workspace not found")
	}
	nameWithOwner, number, err := t.resolveReference(ctx, ws.Path, req.Reference)
	if err != nil {
		return workspace.TrackedPullRequest{}, err
	}
	details, err := t.detailsResolver(ctx, github.PullRequestQuery{
		Root: ws.Path, NameWithOwner: nameWithOwner, Targets: []github.PullRequestTarget{{Number: number}},
	})
	if err != nil {
		return workspace.TrackedPullRequest{}, err
	}
	if !details.PullRequests[0].Found {
		return workspace.TrackedPullRequest{}, apperror.New(apperror.NotFound,
			"pull request not found: "+nameWithOwner+"#"+strconv.Itoa(number))
	}
	entry := workspace.TrackedPullRequest{
		PullRequest: *boundPullRequest(details.PullRequests[0]), Source: req.Source,
		OriginTabID: req.OriginTabID, OriginSessionID: req.OriginSessionID,
	}
	entry = t.register(ws, entry)
	t.speedUp(ws.ID)
	return entry, nil
}

// register adds or refreshes a registered pull request, persists it and
// reports it, and returns the entry as tracked.
func (t *Tracker) register(ws workspace.Workspace, entry workspace.TrackedPullRequest) workspace.TrackedPullRequest {
	key := keyOf(entry.PullRequest.NameWithOwner, entry.PullRequest.Number)
	t.mu.Lock()
	registered := t.registered[ws.ID]
	if registered == nil {
		registered = make(map[prKey]*registeredPR)
		t.registered[ws.ID] = registered
	}
	if existing, ok := registered[key]; ok {
		entry.Source = existing.entry.Source
		entry.OriginTabID = existing.entry.OriginTabID
		entry.OriginSessionID = existing.entry.OriginSessionID
	}
	registered[key] = &registeredPR{entry: entry, finishedAt: t.finishedAt(entry.PullRequest, time.Time{})}
	t.mu.Unlock()
	t.persistTracked(ws.ID, entry)
	t.publishTracked(ws, entry, false)
	return entry
}

// Unwatch stops tracking a registered pull request, named by its URL,
// owner/name#number, or a number only one registered pull request has, and
// returns it.
func (t *Tracker) Unwatch(ctx context.Context, workspaceID string, reference string) (workspace.PullRequest, error) {
	ws, ok := t.instances.Get(workspaceID)
	if !ok {
		return workspace.PullRequest{}, apperror.New(apperror.NotFound, "workspace not found")
	}
	t.mu.Lock()
	entries := make([]workspace.TrackedPullRequest, 0, len(t.registered[workspaceID]))
	for _, registered := range t.registered[workspaceID] {
		entries = append(entries, registered.entry)
	}
	t.mu.Unlock()
	pr, err := findTracked(entries, reference)
	if err != nil {
		return workspace.PullRequest{}, err
	}
	key := keyOf(pr.NameWithOwner, pr.Number)
	t.mu.Lock()
	registered, ok := t.registered[workspaceID][key]
	delete(t.registered[workspaceID], key)
	t.mu.Unlock()
	if !ok {
		return pr, nil // untracked meanwhile
	}
	if t.untrackPR != nil {
		if err := t.untrackPR(ctx, workspaceID, pr.NameWithOwner, pr.Number); err != nil {
			return workspace.PullRequest{}, err
		}
	}
	t.publishTracked(ws, registered.entry, true)
	return pr, nil
}

// Restore tracks a registered pull request read from storage at boot;
// finishedAt is when it was seen merged or closed, zero while open.
func (t *Tracker) Restore(workspaceID string, entry workspace.TrackedPullRequest, finishedAt time.Time) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.registered[workspaceID] == nil {
		t.registered[workspaceID] = make(map[prKey]*registeredPR)
	}
	key := keyOf(entry.PullRequest.NameWithOwner, entry.PullRequest.Number)
	t.registered[workspaceID][key] = &registeredPR{entry: entry, finishedAt: finishedAt}
}

// ListTracked returns the pull requests a workspace tracks: its branch's
// first, then the registered ones, newest number first. A registered pull
// request that is also the branch's is listed once, with its source.
func (t *Tracker) ListTracked(workspaceID string) []workspace.TrackedPullRequest {
	ws, _ := t.instances.Get(workspaceID)
	t.mu.Lock()
	defer t.mu.Unlock()
	listed := make([]workspace.TrackedPullRequest, 0, len(t.registered[workspaceID])+1)
	var branchKey prKey
	if ws.PullRequest != nil {
		branchKey = keyOf(ws.PullRequest.NameWithOwner, ws.PullRequest.Number)
		branch := workspace.TrackedPullRequest{PullRequest: *ws.PullRequest, Source: workspace.PullRequestSourceBranch}
		if registered, ok := t.registered[workspaceID][branchKey]; ok {
			branch.Source = registered.entry.Source
			branch.OriginTabID = registered.entry.OriginTabID
			branch.OriginSessionID = registered.entry.OriginSessionID
		}
		listed = append(listed, branch)
	}
	others := make([]workspace.TrackedPullRequest, 0, len(t.registered[workspaceID]))
	for key, registered := range t.registered[workspaceID] {
		if ws.PullRequest == nil || key != branchKey {
			others = append(others, registered.entry)
		}
	}
	slices.SortFunc(others, func(a, b workspace.TrackedPullRequest) int {
		return b.PullRequest.Number - a.PullRequest.Number
	})
	return append(listed, others...)
}

// resolveReference turns a pull request reference into its repository and
// number; a bare number belongs to the repository gh resolves for root.
func (t *Tracker) resolveReference(ctx context.Context, root string, reference string) (string, int, error) {
	reference = strings.TrimSpace(reference)
	if nameWithOwner, number, ok := github.ParsePullRequestURL(reference); ok {
		return nameWithOwner, number, nil
	}
	nameWithOwner, numberText, hasRepository := strings.Cut(reference, "#")
	if !hasRepository {
		numberText, nameWithOwner = reference, ""
	}
	number, err := strconv.Atoi(numberText)
	if err != nil || number <= 0 || (hasRepository && nameWithOwner != "" && !strings.Contains(nameWithOwner, "/")) {
		return "", 0, apperror.New(apperror.InvalidParams,
			"expected a pull request URL, owner/name#number or a number: "+reference)
	}
	if nameWithOwner != "" {
		return nameWithOwner, number, nil
	}
	nameWithOwner, err = t.baseRepository(ctx, root)
	return nameWithOwner, number, err
}

// baseRepository returns the repository gh resolves for root, cached.
func (t *Tracker) baseRepository(ctx context.Context, root string) (string, error) {
	t.mu.Lock()
	cached, ok := t.baseRepositories[root]
	t.mu.Unlock()
	if ok {
		return cached, nil
	}
	nameWithOwner, err := t.repositoryResolver(ctx, root)
	if err != nil {
		return "", err
	}
	t.mu.Lock()
	t.baseRepositories[root] = nameWithOwner
	t.mu.Unlock()
	return nameWithOwner, nil
}

// finishedAt keeps when a pull request was first seen merged or closed.
func (t *Tracker) finishedAt(pr workspace.PullRequest, previous time.Time) time.Time {
	if !isFinished(pr) {
		return time.Time{}
	}
	if previous.IsZero() {
		return t.now()
	}
	return previous
}

func isFinished(pr workspace.PullRequest) bool {
	state := strings.ToUpper(pr.GitHubState)
	return state == "MERGED" || state == "CLOSED"
}

// findTracked finds the tracked pull request a reference names: a URL,
// owner/name#number, or a number that only one tracked pull request has.
func findTracked(tracked []workspace.TrackedPullRequest, reference string) (workspace.PullRequest, error) {
	nameWithOwner, number, ok := github.ParsePullRequestURL(reference)
	if !ok {
		repository, numberText, hasRepository := strings.Cut(strings.TrimSpace(reference), "#")
		if !hasRepository {
			numberText, repository = repository, ""
		}
		number, _ = strconv.Atoi(numberText)
		nameWithOwner = repository
	}
	var matches []workspace.PullRequest
	for _, entry := range tracked {
		pr := entry.PullRequest
		if pr.Number == number && (nameWithOwner == "" || strings.EqualFold(pr.NameWithOwner, nameWithOwner)) {
			matches = append(matches, pr)
		}
	}
	switch len(matches) {
	case 1:
		return matches[0], nil
	case 0:
		return workspace.PullRequest{}, apperror.New(apperror.NotFound, "no tracked pull request matches "+reference)
	default:
		return workspace.PullRequest{}, apperror.New(apperror.InvalidParams,
			reference+" matches pull requests in several repositories; use owner/name#number")
	}
}
