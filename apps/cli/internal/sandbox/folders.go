package sandbox

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/git"
)

// sharedFolders are the folders ordinary development work writes to, under
// the home folder: dependency and build caches.
var sharedFolders = []string{
	"Library/Caches", "Library/Application Support/go", "Library/pnpm",
	".cache", ".npm", ".bun", ".yarn", ".pnpm-store", "go/pkg",
	".cargo/registry", ".cargo/git", ".gradle", ".m2",
}

// defaultFolders are what every sandboxed process may write besides its
// workspace: temporary folders and caches. Shells put here-documents
// directly into /tmp and /var/tmp.
func defaultFolders() []string {
	folders := []string{"/tmp", "/var/tmp", userTempFolder()}
	if home, err := os.UserHomeDir(); err == nil {
		for _, folder := range sharedFolders {
			folders = append(folders, filepath.Join(home, folder))
		}
	}
	return folders
}

// userTempFolder is the user's temporary folder. On macOS it is
// /var/folders/<x>/<y>/T, and tools also use its neighbor C for caches.
func userTempFolder() string {
	dir := filepath.Clean(os.TempDir())
	if filepath.Base(dir) == "T" && strings.Contains(dir, "/var/folders/") {
		return filepath.Dir(dir)
	}
	return dir
}

// workspaceRules returns what a process of the workspace may write there,
// and the Git hooks folders it may not: a hook runs later, outside the
// sandbox.
func (s *Service) workspaceRules(ctx context.Context, path string) (allow, deny []string, err error) {
	allow = []string{path}
	if s.deps.ContextLinkName != "" {
		allow = append(allow, filepath.Join(path, s.deps.ContextLinkName))
	}
	layout, isRepository := git.ResolveLayout(path)
	if !isRepository {
		return allow, nil, nil
	}
	allow = append(allow, layout.GitDir, layout.CommonDir)
	deny = []string{filepath.Join(layout.CommonDir, "hooks")}
	hooks, err := s.deps.HooksDir(ctx, path)
	if err != nil {
		return nil, nil, fmt.Errorf("find the Git hooks folder: %w", err)
	}
	// A hooks folder among the workspace's own files (husky) stays writable:
	// installing dependencies writes it, and it is reviewed like other files.
	if !isWithin(hooks, path) || isWithin(hooks, layout.CommonDir) {
		deny = append(deny, hooks)
	}
	return allow, deny, nil
}

// isWithin reports whether path is dir or inside it.
func isWithin(path, dir string) bool {
	rel, err := filepath.Rel(dir, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, "../")
}

// covers reports whether the file or folder at path is dir or inside it. It
// also compares the folders themselves, as macOS ignores case in names.
func covers(dir, path string) bool {
	if isWithin(path, dir) {
		return true
	}
	folder, err := os.Stat(dir)
	if err != nil {
		return false
	}
	for parent := path; ; parent = filepath.Dir(parent) {
		if info, err := os.Stat(parent); err == nil && os.SameFile(info, folder) {
			return true
		}
		if parent == filepath.Dir(parent) {
			return false
		}
	}
}

// maxLinks bounds the links to missing files that realPath follows.
const maxLinks = 40

// realPath resolves the symlinks of path, as the kernel matches real paths.
// The part that does not exist yet is kept as it is.
func realPath(path string) (string, error) { return resolvePath(path, maxLinks) }

func resolvePath(path string, links int) (string, error) {
	real, err := filepath.EvalSymlinks(path)
	if err == nil {
		return real, nil
	}
	parent := filepath.Dir(path)
	if !errors.Is(err, fs.ErrNotExist) || parent == path || links == 0 {
		return "", fmt.Errorf("resolve %s: %w", path, err)
	}
	real, err = resolvePath(parent, links)
	if err != nil {
		return "", err
	}
	real = filepath.Join(real, filepath.Base(path))
	// Writing to a link whose target is missing creates the target.
	target, err := os.Readlink(real)
	if err != nil {
		return real, nil //nolint:nilerr // not a link
	}
	if !filepath.IsAbs(target) {
		target = filepath.Join(filepath.Dir(real), target)
	}
	return resolvePath(target, links-1)
}

// realPrefixes resolves path prefixes. A prefix that is itself a symlink to a
// file (a dotfiles setup) counts both where it is and where it points.
func realPrefixes(prefixes []string) ([]string, error) {
	var paths []string
	for _, prefix := range prefixes {
		parent, err := realPath(filepath.Dir(prefix))
		if err != nil {
			return nil, err
		}
		target, err := realPath(prefix)
		if err != nil {
			return nil, err
		}
		paths = append(paths, filepath.Join(parent, filepath.Base(prefix)))
		if target != paths[len(paths)-1] {
			paths = append(paths, target)
		}
	}
	return paths, nil
}

func realPaths(paths []string) ([]string, error) {
	out := make([]string, 0, len(paths))
	seen := map[string]bool{}
	for _, path := range paths {
		real, err := realPath(path)
		if err != nil {
			return nil, err
		}
		if !seen[real] {
			seen[real] = true
			out = append(out, real)
		}
	}
	return out, nil
}
