package contextlink

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
	"yishan/apps/cli/internal/workspace"

	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/workspace/worktree"
)

// contextMarkerName identifies daemon-owned context directories in non-git workspaces.
const contextMarkerName = ".yishan-context"

// SyncContextLinkRequest applies the project-level `contextEnabled` flag to a
// set of existing workspace worktree paths. For git projects (`NonGit: false`)
// the per-repo context folder is ensured and a `.my-context` symlink is created
// in each worktree; when disabled, only symlinks pointing at this repo's
// context folder are removed. For non-git projects (`NonGit: true`) each
// worktree gets a real `.my-context` directory marked as daemon-owned; when
// disabled, only the marked directory is removed. User-created folders and
// unrelated symlinks are left alone in both modes.
type SyncContextLinkRequest struct {
	RepoKey       string   `json:"repoKey"`
	ProjectID     string   `json:"projectId,omitempty"`
	NonGit        bool     `json:"nonGit"`
	Enabled       bool     `json:"enabled"`
	WorktreePaths []string `json:"worktreePaths"`
}

// syncContextLinkResult reports per-path outcomes so the caller can surface
// any non-fatal failures without aborting the whole batch.
type syncContextLinkResult struct {
	Updated []string          `json:"updated"`
	Skipped []string          `json:"skipped"`
	Errors  map[string]string `json:"errors"`
}

// SyncContextLink walks the provided worktree paths and aligns each one with
// the requested context state. Failures on individual paths are recorded in
// the result rather than aborting, which matches the UI semantics: the user
// flipped a single toggle and expects best-effort propagation.
func SyncContextLink(req SyncContextLinkRequest) (syncContextLinkResult, error) {
	var contextPath string
	if !req.NonGit {
		identity, err := ResolveContextIdentity(req.RepoKey, req.ProjectID, req.WorktreePaths)
		if err != nil {
			return syncContextLinkResult{}, err
		}
		contextKey, err := worktree.SafeRelativePath(identity, "contextKey")
		if err != nil {
			return syncContextLinkResult{}, err
		}
		contextPath, err = DefaultContextPath(contextKey)
		if err != nil {
			return syncContextLinkResult{}, err
		}
	}
	result := syncContextLinkResult{
		Updated: make([]string, 0, len(req.WorktreePaths)),
		Skipped: make([]string, 0),
		Errors:  make(map[string]string),
	}

	paths := make([]string, 0, len(req.WorktreePaths))
	seen := make(map[string]struct{}, len(req.WorktreePaths))
	for _, raw := range req.WorktreePaths {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			result.Skipped = append(result.Skipped, raw)
			continue
		}
		// Require an absolute or `~`-rooted path so a malformed caller cannot
		// trick the daemon into operating on its current working directory.
		if !filepath.IsAbs(trimmed) && trimmed != "~" && !strings.HasPrefix(trimmed, "~/") {
			result.Errors[raw] = "worktree path must be absolute"
			continue
		}
		path, err := worktree.AbsUserPath(trimmed)
		if err != nil {
			result.Errors[raw] = fmt.Sprintf("invalid worktree path: %v", err)
			continue
		}
		if _, dup := seen[path]; dup {
			continue
		}
		seen[path] = struct{}{}
		paths = append(paths, path)

		var opErr error
		ranOp := false
		if req.NonGit {
			ranOp = true
			if req.Enabled {
				opErr = ensureNonGitContextDir(path)
			} else {
				opErr = removeNonGitContextDir(path)
			}
		} else if !req.Enabled {
			ranOp = true
			opErr = removeContextLink(contextPath, path)
		}
		if opErr != nil {
			result.Errors[path] = opErr.Error()
			continue
		}
		if ranOp {
			result.Updated = append(result.Updated, path)
		}
	}

	if req.NonGit || !req.Enabled {
		return result, nil
	}

	for _, path := range paths {
		opErr := EnsureContextLink(contextPath, path)
		if opErr != nil {
			result.Errors[path] = opErr.Error()
			continue
		}
		result.Updated = append(result.Updated, path)
	}

	return result, nil
}

// ensureNonGitContextDir creates a real `.my-context` directory inside the
// worktree for a non-git project, marking it as daemon-owned with a marker
// file. Idempotent: an existing marked directory is left untouched, and no
// git exclude is written (there is no `.git` to exclude from). A leftover
// symlink (folder was a git project before) is left alone so the marker can
// never land inside the old project's shared context dir.
func ensureNonGitContextDir(worktreePath string) error {
	dir := filepath.Join(worktreePath, workspace.ContextLinkName)
	if info, err := os.Lstat(dir); err == nil {
		if info.Mode()&os.ModeSymlink != 0 {
			// Symlink owned by the git-project path; leave alone.
			return nil
		}
		if info.IsDir() {
			marker := filepath.Join(dir, contextMarkerName)
			if _, err := os.Stat(marker); err == nil {
				return nil
			} else if !os.IsNotExist(err) {
				return fmt.Errorf("inspect context marker: %w", err)
			}
			if err := os.WriteFile(marker, []byte("yishan context root\n"), 0o644); err != nil {
				return fmt.Errorf("write context marker: %w", err)
			}
			return nil
		}
	} else if !os.IsNotExist(err) {
		return fmt.Errorf("inspect context dir: %w", err)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("ensure context dir: %w", err)
	}
	if err := os.WriteFile(filepath.Join(dir, contextMarkerName), []byte("yishan context root\n"), 0o644); err != nil {
		return fmt.Errorf("write context marker: %w", err)
	}
	return nil
}

// removeNonGitContextDir removes `<worktreePath>/.my-context` only when it is a
// real directory carrying the daemon-owned marker file. Symlinks (from a
// previous git-project setup) and unmarked user directories are left untouched.
// Returns nil when there is nothing to remove.
func removeNonGitContextDir(worktreePath string) error {
	dir := filepath.Join(worktreePath, workspace.ContextLinkName)
	info, err := os.Lstat(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return fmt.Errorf("inspect context dir: %w", err)
	}
	if info.Mode()&os.ModeSymlink != 0 {
		// Symlink owned by the git-project path; leave alone.
		return nil
	}
	marker := filepath.Join(dir, contextMarkerName)
	if _, err := os.Stat(marker); err != nil {
		if os.IsNotExist(err) {
			// User-created folder without the marker; leave alone.
			return nil
		}
		return fmt.Errorf("inspect context marker: %w", err)
	}
	if err := os.RemoveAll(dir); err != nil {
		return fmt.Errorf("remove context dir: %w", err)
	}
	return nil
}

// ensureContextLink creates the per-repo context directory (if missing) and
// links it from `<worktreePath>/.my-context`. It is idempotent: if the link is
// already correct, it is left in place; existing non-symlink entries at the
// link path are left untouched to avoid clobbering user data.
func EnsureContextLink(contextPath string, worktreePath string) error {
	if err := os.MkdirAll(contextPath, 0o755); err != nil {
		return fmt.Errorf("ensure context dir: %w", err)
	}

	EnsureGitExclude(worktreePath, workspace.ContextLinkName)

	linkPath := filepath.Join(worktreePath, workspace.ContextLinkName)
	info, err := os.Lstat(linkPath)
	if err == nil {
		if info.Mode()&os.ModeSymlink == 0 {
			return nil
		}
		existingTarget, readErr := os.Readlink(linkPath)
		if readErr == nil && existingTarget == contextPath {
			return nil
		}
		if removeErr := os.Remove(linkPath); removeErr != nil {
			return fmt.Errorf("remove stale context link: %w", removeErr)
		}
	} else if !os.IsNotExist(err) {
		return fmt.Errorf("inspect context link: %w", err)
	}

	if err := os.Symlink(contextPath, linkPath); err != nil {
		if runtime.GOOS == "windows" {
			return fmt.Errorf(
				"create context symlink: %w (on Windows, enable Developer Mode or grant SeCreateSymbolicLinkPrivilege)",
				err,
			)
		}
		return fmt.Errorf("create context symlink: %w", err)
	}
	return nil
}

// ensureGitExclude appends pattern to the repository's .git/info/exclude so
// the entry stays local (not committed via .gitignore). It resolves the common
// git directory for both regular repos and worktrees, and is idempotent.
func EnsureGitExclude(worktreePath string, pattern string) {
	gitEntry := filepath.Join(worktreePath, ".git")

	info, err := os.Lstat(gitEntry)
	if err != nil {
		return
	}

	var commonDir string
	if info.Mode().IsRegular() {
		content, err := os.ReadFile(gitEntry)
		if err != nil {
			return
		}
		line := strings.TrimSpace(string(content))
		gitDirPath, ok := strings.CutPrefix(line, "gitdir: ")
		if !ok {
			return
		}
		commonDir = filepath.Clean(filepath.Join(gitDirPath, "..", ".."))
	} else if info.IsDir() {
		commonDir = gitEntry
	} else {
		return
	}

	appendExcludePattern(filepath.Join(commonDir, "info", "exclude"), pattern)
}

// appendExcludePattern appends a single pattern line to the exclude file if it
// is not already present. The file and its parent directory are created on
// demand.
func appendExcludePattern(excludePath string, pattern string) {
	content, err := os.ReadFile(excludePath)
	if err != nil && !os.IsNotExist(err) {
		return
	}

	for line := range strings.SplitSeq(string(content), "\n") {
		if strings.TrimSpace(line) == pattern {
			return
		}
	}

	if err := os.MkdirAll(filepath.Dir(excludePath), 0o755); err != nil {
		return
	}

	f, err := os.OpenFile(excludePath, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o644)
	if err != nil {
		return
	}
	defer f.Close()

	line := pattern + "\n"
	if len(content) > 0 && content[len(content)-1] != '\n' {
		line = "\n" + line
	}

	_, _ = f.WriteString(line) // best-effort, like the early returns above
}

// removeContextLink removes `<worktreePath>/.my-context` only if it is a
// symlink pointing at `contextPath`. Non-symlink entries and symlinks with
// other targets are left untouched to avoid clobbering user data. Returns nil
// when there is nothing to remove.
func removeContextLink(contextPath string, worktreePath string) error {
	linkPath := filepath.Join(worktreePath, workspace.ContextLinkName)
	info, err := os.Lstat(linkPath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return fmt.Errorf("inspect context link: %w", err)
	}
	if info.Mode()&os.ModeSymlink == 0 {
		// User-created folder/file; leave alone.
		return nil
	}
	existingTarget, readErr := os.Readlink(linkPath)
	if readErr != nil {
		return fmt.Errorf("read context link: %w", readErr)
	}
	if existingTarget != contextPath {
		// Symlink points somewhere else; the user or another tool owns it.
		return nil
	}
	if err := os.Remove(linkPath); err != nil {
		return fmt.Errorf("remove context link: %w", err)
	}
	return nil
}

// MergeContextLinkEntries adds shared context entries to the recursive listing.
func MergeContextLinkEntries(
	ctx context.Context, root, path string, entries []files.FileEntry,
) ([]files.FileEntry, error) {
	contextEntries, err := listContextLinkEntries(ctx, root, path)
	if err != nil {
		return nil, err
	}
	if len(contextEntries) == 0 {
		return entries, nil
	}
	return mergeContextEntries(ctx, entries, contextEntries)
}

func mergeContextEntries(ctx context.Context, entries, contextEntries []files.FileEntry) ([]files.FileEntry, error) {
	entryByPath := make(map[string]files.FileEntry, len(entries)+len(contextEntries))
	for _, group := range [][]files.FileEntry{entries, contextEntries} {
		for _, entry := range group {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			entryByPath[entry.Path] = entry
		}
	}
	merged := make([]files.FileEntry, 0, len(entryByPath))
	for _, entry := range entryByPath {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		merged = append(merged, entry)
	}
	sort.Slice(merged, func(left, right int) bool { return merged[left].Path < merged[right].Path })
	return merged, ctx.Err()
}

func listContextLinkEntries(ctx context.Context, root string, path string) ([]files.FileEntry, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	cleanPath := filepath.ToSlash(filepath.Clean(path))
	if cleanPath == "." {
		cleanPath = ""
	}
	if cleanPath != "" && cleanPath != workspace.ContextLinkName &&
		!strings.HasPrefix(cleanPath, workspace.ContextLinkName+"/") {
		return nil, nil
	}
	contextRoot, entries, err := resolveListingContext(ctx, root, cleanPath)
	if err != nil {
		return nil, err
	}
	if contextRoot == "" {
		return entries, nil
	}
	err = filepath.WalkDir(contextRoot, func(fullPath string, entry os.DirEntry, walkErr error) error {
		return appendContextEntry(ctx, contextRoot, cleanPath, fullPath, entry, walkErr, &entries)
	})
	if err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return entries, nil
}

func resolveListingContext(ctx context.Context, root, cleanPath string) (string, []files.FileEntry, error) {
	linkPath := filepath.Join(root, workspace.ContextLinkName)
	contextInfo, err := os.Stat(linkPath)
	if ctx.Err() != nil {
		return "", nil, ctx.Err()
	}
	if err != nil || !contextInfo.IsDir() {
		return "", contextLinkFallbackEntry(linkPath, cleanPath), ctx.Err()
	}
	contextRoot, err := filepath.EvalSymlinks(linkPath)
	if ctx.Err() != nil {
		return "", nil, ctx.Err()
	}
	if err != nil {
		return "", contextLinkFallbackEntry(linkPath, cleanPath), ctx.Err()
	}
	entries := []files.FileEntry{}
	if cleanPath == "" || cleanPath == workspace.ContextLinkName {
		entries = append(entries, files.FileEntry{
			Path:       workspace.ContextLinkName,
			Name:       workspace.ContextLinkName,
			IsDir:      true,
			Size:       contextInfo.Size(),
			Mode:       uint32(contextInfo.Mode()),
			ModifiedAt: contextInfo.ModTime().UTC().Format(time.RFC3339),
		})
	}
	return contextRoot, entries, ctx.Err()
}

func appendContextEntry(
	ctx context.Context,
	contextRoot, cleanPath, fullPath string,
	entry os.DirEntry,
	walkErr error,
	entries *[]files.FileEntry,
) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if walkErr != nil {
		return walkErr
	}
	if fullPath == contextRoot {
		return nil
	}
	if entry.Name() == ".git" {
		if entry.IsDir() {
			return filepath.SkipDir
		}
		return nil
	}
	relFromContext, err := filepath.Rel(contextRoot, fullPath)
	if err != nil {
		return err
	}
	relPath := filepath.ToSlash(filepath.Join(workspace.ContextLinkName, relFromContext))
	if cleanPath != "" && relPath != cleanPath && !strings.HasPrefix(relPath, cleanPath+"/") {
		if entry.IsDir() {
			return filepath.SkipDir
		}
		return nil
	}
	info, err := entry.Info()
	if err != nil {
		return err
	}
	*entries = append(*entries, files.FileEntry{Path: relPath, Name: entry.Name(), IsDir: entry.IsDir(),
		Size: info.Size(), Mode: uint32(info.Mode()), ModifiedAt: info.ModTime().UTC().Format(time.RFC3339)})
	return ctx.Err()
}

func contextLinkFallbackEntry(linkPath string, cleanPath string) []files.FileEntry {
	if cleanPath != "" && cleanPath != workspace.ContextLinkName {
		return nil
	}

	info, err := os.Lstat(linkPath)
	if err != nil {
		return nil
	}
	return []files.FileEntry{{
		Path:       workspace.ContextLinkName,
		Name:       workspace.ContextLinkName,
		IsDir:      false,
		Size:       info.Size(),
		Mode:       uint32(info.Mode()),
		ModifiedAt: info.ModTime().UTC().Format(time.RFC3339),
	}}
}
