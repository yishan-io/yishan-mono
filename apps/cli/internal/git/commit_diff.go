package git

import (
	"context"
	"fmt"
	"regexp"
	"strings"

	"yishan/apps/cli/internal/apperror"
	gitexec "yishan/apps/cli/internal/git/exec"
)

// commitHashPattern accepts a full or abbreviated commit hash and nothing
// else git could read as an option, a range or another revision expression.
var commitHashPattern = regexp.MustCompile(`^[0-9a-fA-F]{4,64}$`)

// ReadCommitDiff returns both sides of one file in a commit, compared with the
// commit's first parent. A side the commit does not have (the file was added or
// deleted, or the commit has no parent) is empty; a renamed file's old side is
// read under its old path.
func (c *Client) ReadCommitDiff(
	ctx context.Context,
	root string,
	commitHash string,
	path string,
) (DiffContent, error) {
	if commitHash == "" || path == "" {
		return DiffContent{}, apperror.New(apperror.InvalidParams, "commitHash and path are required")
	}
	if !commitHashPattern.MatchString(commitHash) {
		return DiffContent{}, apperror.New(apperror.InvalidParams, "commitHash must be a commit hash")
	}
	commit, parent, err := resolveCommit(ctx, root, commitHash)
	if err != nil {
		return DiffContent{}, err
	}
	newContent, hasNew, err := readFileAt(ctx, root, commit, path)
	if err != nil {
		return DiffContent{}, err
	}
	oldContent, hasOld, err := readParentSide(ctx, root, parent, commit, path)
	if err != nil {
		return DiffContent{}, err
	}
	if !hasNew && !hasOld {
		return DiffContent{}, apperror.New(
			apperror.NotFound,
			fmt.Sprintf("%s is not in commit %s", path, commitHash),
		)
	}
	return DiffContent{OldContent: oldContent, NewContent: newContent}, nil
}

// resolveCommit returns the full hashes of a commit and its first parent; the
// parent is empty for a root commit.
func resolveCommit(ctx context.Context, root string, commitHash string) (string, string, error) {
	out, err := gitexec.Output(ctx, root, "rev-list", "--parents", "--max-count=1", commitHash, "--")
	if err != nil && !isUnknownRevisionError(err) && !strings.Contains(err.Error(), "bad object") {
		return "", "", err
	}
	hashes := strings.Fields(out)
	if err != nil || len(hashes) == 0 {
		return "", "", apperror.New(apperror.NotFound, fmt.Sprintf("commit %s was not found", commitHash))
	}
	if len(hashes) == 1 {
		return hashes[0], "", nil
	}
	return hashes[0], hashes[1], nil
}

// readParentSide reads path as it was in parent, under its old name when the
// commit renamed it.
func readParentSide(ctx context.Context, root, parent, commit, path string) (string, bool, error) {
	if parent == "" {
		return "", false, nil
	}
	content, found, err := readFileAt(ctx, root, parent, path)
	if err != nil || found {
		return content, found, err
	}
	oldPath, err := renamedFrom(ctx, root, parent, commit, path)
	if err != nil || oldPath == "" {
		return "", false, err
	}
	return readFileAt(ctx, root, parent, oldPath)
}

// renamedFrom returns the path a file had in parent when commit renamed it to
// path, or "" when it did not.
func renamedFrom(ctx context.Context, root, parent, commit, path string) (string, error) {
	out, err := gitexec.Output(
		ctx, root, "diff", "--name-status", "--find-renames", "--diff-filter=R", "-z", parent, commit, "--",
	)
	if err != nil {
		return "", err
	}
	// With -z each rename is three NUL-terminated fields: status, old path, new path.
	fields := strings.Split(out, "\x00")
	for i := 0; i+2 < len(fields); i += 3 {
		if fields[i+2] == path {
			return fields[i+1], nil
		}
	}
	return "", nil
}

// readFileAt reads a file as it is in a commit, and whether the commit has it.
// An entry that is not a file, such as a submodule, has no content.
func readFileAt(ctx context.Context, root, commit, path string) (string, bool, error) {
	entry, err := gitexec.Output(ctx, root, "ls-tree", "--full-tree", "-z", commit, "--", path)
	if err != nil || entry == "" {
		return "", false, err
	}
	// An entry is "<mode> <type> <hash>\t<path>".
	fields := strings.Fields(entry)
	if len(fields) < 3 || fields[1] != "blob" {
		return "", true, nil
	}
	content, err := gitexec.Output(ctx, root, "cat-file", "blob", fields[2])
	if err != nil {
		return "", false, err
	}
	return content, true, nil
}
