package git

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"yishan/apps/cli/internal/apperror"
	gitexec "yishan/apps/cli/internal/git/exec"
)

func (c *Client) BranchStatus(ctx context.Context, root string) (BranchStatus, error) {
	// `git status --branch --porcelain=v2` returns both the upstream tracking
	// branch and the ahead/behind counts in a single subprocess call, replacing
	// two sequential rev-parse + rev-list calls.
	out, err := gitexec.Output(ctx, root, "status", "--branch", "--porcelain=v2")
	if err != nil {
		return BranchStatus{}, err
	}

	var hasUpstream bool
	ahead := 0

	for line := range strings.SplitSeq(out, "\n") {
		// # branch.ab +<ahead> -<behind>
		if strings.HasPrefix(line, "# branch.ab ") {
			hasUpstream = true
			fields := strings.Fields(line)
			if len(fields) >= 3 {
				_, _ = fmt.Sscanf(fields[2], "+%d", &ahead)
			}
		}
		// # branch.upstream <remote>/<branch>  (only present when tracking branch exists)
		if strings.HasPrefix(line, "# branch.upstream ") {
			hasUpstream = true
		}
	}

	return BranchStatus{HasUpstream: hasUpstream, AheadCount: ahead}, nil
}

// ErrNotOnBranch reports a working tree whose HEAD names no branch: a
// detached HEAD, or a repository without commits.
var ErrNotOnBranch = apperror.NewSentinel(apperror.ToolUnavailable, "workspace is not on a branch")

// CurrentBranch returns the checked-out branch, or ErrNotOnBranch.
func (c *Client) CurrentBranch(ctx context.Context, root string) (string, error) {
	branch, err := c.HeadName(ctx, root)
	if err != nil {
		if isUnbornHeadError(err) {
			return "", fmt.Errorf("%w: %s", ErrNotOnBranch, err.Error())
		}
		return "", err
	}
	if branch == "" || branch == "HEAD" {
		return "", ErrNotOnBranch
	}
	return branch, nil
}

// isUnbornHeadError reports the rev-parse failure for HEAD in a repository
// that has no commits yet.
func isUnbornHeadError(err error) bool {
	message := strings.ToLower(err.Error())
	return strings.Contains(message, "ambiguous argument 'head'") ||
		strings.Contains(message, "unknown revision or path not in the working tree")
}

// HeadName returns the branch name or literal HEAD for a detached checkout.
func (c *Client) HeadName(ctx context.Context, root string) (string, error) {
	out, err := c.runReadCommand(ctx, root, "", false, "rev-parse", "--abbrev-ref", "HEAD")
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(out), nil
}

func (c *Client) AuthorName(ctx context.Context, root string) (string, error) {
	out, err := gitexec.Output(ctx, root, "config", "user.name")
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(out), nil
}

// ListBranches lists local and remote-tracking branches of root.
func (c *Client) ListBranches(ctx context.Context, root string) (BranchList, error) {
	out, err := gitexec.Output(ctx, root, "branch", "--all", "--no-color")
	if err != nil {
		return BranchList{}, err
	}
	currentOut, _ := gitexec.Output(ctx, root, "rev-parse", "--abbrev-ref", "HEAD")
	current := strings.TrimSpace(currentOut)
	set := map[string]bool{}
	localSet := map[string]bool{}
	remoteSet := map[string]bool{}
	worktreeSet := map[string]bool{}
	for line := range strings.SplitSeq(out, "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}

		isCurrent := strings.HasPrefix(trimmed, "*")
		isWorktree := strings.HasPrefix(trimmed, "+")
		name := strings.TrimSpace(strings.TrimLeft(trimmed, "*+"))
		name = strings.TrimPrefix(name, "remotes/")
		if strings.HasSuffix(name, "->") || strings.Contains(name, " -> ") || name == "" {
			continue
		}

		set[name] = true
		if strings.Contains(trimmed, "remotes/") {
			remoteSet[name] = true
			continue
		}

		if isWorktree && !isCurrent {
			worktreeSet[name] = true
			continue
		}

		localSet[name] = true
	}
	branches := make([]string, 0, len(set))
	for b := range set {
		branches = append(branches, b)
	}
	localBranches := make([]string, 0, len(localSet))
	for b := range localSet {
		localBranches = append(localBranches, b)
	}
	remoteBranches := make([]string, 0, len(remoteSet))
	for b := range remoteSet {
		remoteBranches = append(remoteBranches, b)
	}
	worktreeBranches := make([]string, 0, len(worktreeSet))
	for b := range worktreeSet {
		worktreeBranches = append(worktreeBranches, b)
	}
	sort.Strings(branches)
	sort.Strings(localBranches)
	sort.Strings(remoteBranches)
	sort.Strings(worktreeBranches)
	if current != "" && !set[current] {
		branches = append([]string{current}, branches...)
		localBranches = append([]string{current}, localBranches...)
	}
	return BranchList{
		CurrentBranch:    current,
		Branches:         branches,
		LocalBranches:    localBranches,
		RemoteBranches:   remoteBranches,
		WorktreeBranches: worktreeBranches,
	}, nil
}

// plainPaths makes git print non-ASCII paths as they are, not as quoted escapes.
const plainPaths = "core.quotePath=false"

// checkTargetBranch rejects a missing target and one that git would read as an
// option: it is passed to git at the start of an argument.
func checkTargetBranch(targetBranch string) error {
	if targetBranch == "" {
		return apperror.New(apperror.InvalidParams, "targetBranch is required")
	}
	if strings.HasPrefix(targetBranch, "-") {
		return apperror.New(apperror.InvalidParams, "targetBranch must not start with -")
	}
	return nil
}

func (c *Client) ListCommitsToTarget(
	ctx context.Context,
	root string,
	targetBranch string,
) (CommitComparison, error) {
	if err := checkTargetBranch(targetBranch); err != nil {
		return CommitComparison{}, err
	}
	resolvedTargetBranch, err := resolveCommitComparisonTarget(ctx, root, targetBranch)
	if err != nil {
		return CommitComparison{}, err
	}

	currentBranch, _ := gitexec.Output(ctx, root, "rev-parse", "--abbrev-ref", "HEAD")
	if !refExists(ctx, root, resolvedTargetBranch) {
		return CommitComparison{
			CurrentBranch:   strings.TrimSpace(currentBranch),
			TargetBranch:    resolvedTargetBranch,
			AllChangedFiles: []commitFile{},
			Commits:         []commit{},
		}, nil
	}
	logOut, err := gitexec.Output(
		ctx,
		root,
		"-c", plainPaths,
		"log",
		"--no-decorate",
		"--date=iso-strict",
		"--name-status",
		"--pretty=format:%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s",
		fmt.Sprintf("%s..HEAD", resolvedTargetBranch),
	)
	if err != nil {
		return CommitComparison{}, err
	}
	allChanged, err := gitexec.Output(
		ctx,
		root,
		"-c", plainPaths,
		"diff",
		"--name-status",
		fmt.Sprintf("%s...HEAD", resolvedTargetBranch),
	)
	if err != nil {
		return CommitComparison{}, err
	}

	commits := make([]commit, 0)
	for record := range strings.SplitSeq(logOut, "\x1e") {
		record = strings.TrimSpace(record)
		if record == "" {
			continue
		}
		lines := make([]string, 0)
		for line := range strings.SplitSeq(record, "\n") {
			lines = append(lines, line)
		}
		meta := strings.Split(lines[0], "\x1f")
		if len(meta) < 5 {
			continue
		}
		fileLines := strings.Join(lines[1:], "\n")
		commits = append(commits, commit{
			Hash:         meta[0],
			ShortHash:    meta[1],
			AuthorName:   meta[2],
			CommittedAt:  meta[3],
			Subject:      meta[4],
			ChangedFiles: parseNameStatusLines(fileLines),
		})
	}

	return CommitComparison{
		CurrentBranch:   strings.TrimSpace(currentBranch),
		TargetBranch:    resolvedTargetBranch,
		AllChangedFiles: parseNameStatusLines(allChanged),
		Commits:         commits,
	}, nil
}

// parseNameStatusLines parses output from git --name-status into gitCommitFile
// entries. Rename/copy lines have three tab-separated fields: status, old path,
// new path. All other lines have two fields: status, path.
func parseNameStatusLines(output string) []commitFile {
	files := make([]commitFile, 0)
	for line := range strings.SplitSeq(output, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		parts := strings.Split(line, "\t")
		if len(parts) < 2 {
			continue
		}
		status := strings.ToUpper(parts[0])
		// Normalise Rnn/Cnn similarity scores (e.g. "R100") to "R"/"C".
		if len(status) > 1 && (status[0] == 'R' || status[0] == 'C') {
			status = string(status[0])
		}
		f := commitFile{Path: parts[1], Status: status}
		if (status == "R" || status == "C") && len(parts) >= 3 {
			f.OldPath = parts[1]
			f.Path = parts[2]
		}
		files = append(files, f)
	}
	return files
}

func resolveCommitComparisonTarget(ctx context.Context, root string, targetBranch string) (string, error) {
	if targetBranch == "" {
		return "", apperror.New(apperror.InvalidParams, "targetBranch is required")
	}

	if refExists(ctx, root, targetBranch) {
		return targetBranch, nil
	}

	branchName := targetBranch
	if strings.Contains(targetBranch, "/") {
		if _, suffix, ok := strings.Cut(targetBranch, "/"); ok {
			branchName = suffix
		}
	}

	if refExists(ctx, root, branchName) {
		return branchName, nil
	}

	remote, err := resolveRemote(ctx, root)
	if err == nil && remote != "" {
		candidate := fmt.Sprintf("%s/%s", remote, branchName)
		if refExists(ctx, root, candidate) {
			return candidate, nil
		}
	}

	return targetBranch, nil
}

func refExists(ctx context.Context, root string, ref string) bool {
	if ref == "" || ref == "HEAD" {
		return false
	}
	_, err := gitexec.Output(ctx, root, "rev-parse", "--verify", ref)
	return err == nil
}

func (c *Client) BranchDiffSummary(
	ctx context.Context,
	root string,
	targetBranch string,
) (BranchDiffSummary, error) {
	if err := checkTargetBranch(targetBranch); err != nil {
		return BranchDiffSummary{}, err
	}

	ctx, cancel := context.WithTimeout(ctx, branchDiffSummaryTimeout)
	defer cancel()
	numstat, err := c.readBranchNumstat(ctx, root, targetBranch)
	if err != nil {
		return BranchDiffSummary{}, err
	}

	stats := parseNumstat(numstat)
	if err := c.dropMergedPaths(ctx, root, targetBranch, stats); err != nil {
		return BranchDiffSummary{}, err
	}
	files := make([]string, 0, len(stats))
	additions := 0
	deletions := 0
	for path, v := range stats {
		files = append(files, path)
		additions += v[0]
		deletions += v[1]
	}
	sort.Strings(files)

	return BranchDiffSummary{FileCount: len(files), Additions: additions, Deletions: deletions, Files: files}, nil
}

func (c *Client) ReadBranchComparisonDiff(
	ctx context.Context,
	root string,
	targetBranch string,
	path string,
) (DiffContent, error) {
	if targetBranch == "" || path == "" {
		return DiffContent{}, apperror.New(apperror.InvalidParams, "targetBranch and path are required")
	}
	if err := checkTargetBranch(targetBranch); err != nil {
		return DiffContent{}, err
	}
	oldContent, _ := gitexec.Output(ctx, root, "show", fmt.Sprintf("%s:%s", targetBranch, path))
	newContent, _ := gitexec.Output(ctx, root, "show", fmt.Sprintf("HEAD:%s", path))
	return DiffContent{OldContent: oldContent, NewContent: newContent}, nil
}

// readBranchNumstat diffs HEAD against targetBranch. When git does not know
// the target (no such remote, branch never fetched, different default branch),
// it retries with the same fallbacks as ListCommitsToTarget and returns empty
// output when no candidate exists, so callers see "no branch changes".
func (c *Client) readBranchNumstat(ctx context.Context, root string, targetBranch string) (string, error) {
	numstat, err := c.runReadCommand(ctx, root, "", false, "diff", "--numstat", fmt.Sprintf("%s...HEAD", targetBranch))
	if err == nil || !isUnknownRevisionError(err) {
		return numstat, err
	}
	resolved, resolveErr := resolveCommitComparisonTarget(ctx, root, targetBranch)
	if resolveErr != nil || resolved == targetBranch || !refExists(ctx, root, resolved) {
		return "", nil
	}
	return c.runReadCommand(ctx, root, "", false, "diff", "--numstat", fmt.Sprintf("%s...HEAD", resolved))
}

func isUnknownRevisionError(err error) bool {
	message := err.Error()
	return strings.Contains(message, "unknown revision") || strings.Contains(message, "bad revision")
}

// dropMergedPaths removes from stats the paths whose content in HEAD already
// equals the target's: changes that reached the target another way, as a
// squash or rebase merge does, whose commits never become the target's
// ancestors. Only the paths the branch changed are compared.
func (c *Client) dropMergedPaths(ctx context.Context, root string, targetBranch string, stats map[string][2]int) error {
	if len(stats) == 0 {
		return nil
	}
	target, err := resolveCommitComparisonTarget(ctx, root, targetBranch)
	if err != nil || !refExists(ctx, root, target) {
		return nil //nolint:nilerr // without the target there is nothing to compare with
	}
	args := []string{"diff", "--name-only", "--no-renames", target, "HEAD", "--"}
	compared := make([]string, 0, len(stats))
	for path := range stats {
		if !strings.Contains(path, " => ") { // a rename stays: numstat names it "dir/{old => new}"
			compared = append(compared, path)
			args = append(args, ":(literal)"+path)
		}
	}
	if len(compared) == 0 {
		return nil
	}
	out, err := c.runReadCommand(ctx, root, "", false, args...)
	if err != nil {
		return err
	}
	differs := make(map[string]bool)
	for _, path := range gitexec.SplitNonEmptyLines(out) {
		differs[path] = true
	}
	for _, path := range compared {
		if !differs[path] {
			delete(stats, path)
		}
	}
	return nil
}
