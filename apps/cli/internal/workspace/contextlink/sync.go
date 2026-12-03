package contextlink

import (
	"fmt"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/workspace/worktree"
)

// SyncRequest applies the project-level `contextEnabled` flag to a
// set of existing workspace worktree paths. The per-repo context folder is
// ensured and a `.my-context` symlink is created in each worktree; when
// disabled, only symlinks pointing at this repo's context folder are removed.
// User-created folders and unrelated symlinks are left alone.
type SyncRequest struct {
	RepoKey       string
	ProjectID     string
	Enabled       bool
	WorktreePaths []string
}

// syncResult reports per-path outcomes so the caller can surface
// any non-fatal failures without aborting the whole batch.
type syncResult struct {
	Updated []string
	Skipped []string
	Errors  map[string]string
}

// Sync walks the provided worktree paths and aligns each one with
// the requested context state. Failures on individual paths are recorded in
// the result rather than aborting, which matches the UI semantics: the user
// flipped a single toggle and expects best-effort propagation.
func Sync(req SyncRequest) (syncResult, error) {
	identity, err := ResolveIdentity(req.RepoKey, req.ProjectID, req.WorktreePaths)
	if err != nil {
		return syncResult{}, err
	}
	contextKey, err := worktree.SafeRelativePath(identity, "contextKey")
	if err != nil {
		return syncResult{}, err
	}
	contextPath, err := DefaultPath(contextKey)
	if err != nil {
		return syncResult{}, err
	}
	result := syncResult{
		Updated: make([]string, 0, len(req.WorktreePaths)),
		Skipped: make([]string, 0),
		Errors:  make(map[string]string),
	}

	paths := make([]string, 0, len(req.WorktreePaths))
	seen := make(map[string]struct{}, len(req.WorktreePaths))
	for _, raw := range req.WorktreePaths {
		if raw == "" {
			result.Skipped = append(result.Skipped, raw)
			continue
		}
		// Require an absolute or `~`-rooted path so a malformed caller cannot
		// trick the daemon into operating on its current working directory.
		if !filepath.IsAbs(raw) && raw != "~" && !strings.HasPrefix(raw, "~/") {
			result.Errors[raw] = "worktree path must be absolute"
			continue
		}
		path, err := worktree.AbsUserPath(raw)
		if err != nil {
			result.Errors[raw] = fmt.Sprintf("invalid worktree path: %v", err)
			continue
		}
		if _, dup := seen[path]; dup {
			continue
		}
		seen[path] = struct{}{}
		paths = append(paths, path)
	}

	apply := EnsureLink
	if !req.Enabled {
		apply = removeContextLink
	}
	for _, path := range paths {
		opErr := apply(contextPath, path)
		if opErr != nil {
			result.Errors[path] = opErr.Error()
			continue
		}
		result.Updated = append(result.Updated, path)
	}

	return result, nil
}
