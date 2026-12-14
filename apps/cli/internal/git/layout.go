package git

import (
	"context"
	"os"
	"path/filepath"
	"strings"
)

// Layout locates the Git metadata of one working tree.
//
// In a main working tree, .git is a directory and GitDir and CommonDir are
// both that directory. In a linked worktree, .git is a file that points at a
// per-worktree GitDir (HEAD, index); refs, packed-refs, and info/exclude live
// in the CommonDir that GitDir/commondir names.
type Layout struct {
	Root      string
	GitDir    string
	CommonDir string
}

// ResolveLayout reads the Git layout of root. When root has no readable .git
// directory or gitdir file, it returns false and a Layout whose GitDir and
// CommonDir are root/.git.
func ResolveLayout(root string) (Layout, bool) {
	entry := filepath.Join(root, ".git")
	layout := Layout{Root: root, GitDir: entry, CommonDir: entry}
	info, err := os.Lstat(entry)
	if err != nil {
		return layout, false
	}
	if info.IsDir() {
		return layout, true
	}
	if !info.Mode().IsRegular() {
		return layout, false
	}
	gitDir, ok := readGitDirFile(root, entry)
	if !ok {
		return layout, false
	}
	layout.GitDir = gitDir
	layout.CommonDir = readCommonDir(gitDir)
	return layout, true
}

// PathKind says what a changed path means for one working tree.
type PathKind int

const (
	// PathOutside is not Git metadata; it may be a working tree file.
	PathOutside PathKind = iota
	// PathMetadata is Git metadata of this working tree, such as its index.
	PathMetadata
	// PathBranch can move this working tree's branch or its tip: HEAD, a
	// branch ref, or packed-refs.
	PathBranch
	// PathForeign is shared Git metadata that belongs to other working trees.
	PathForeign
)

// Classify says what a change at path means for this working tree.
func (l Layout) Classify(path string) PathKind {
	if rel, ok := relativeTo(l.GitDir, path); ok {
		if rel == "HEAD" || (l.GitDir == l.CommonDir && isSharedBranchPath(rel)) {
			return PathBranch
		}
		return PathMetadata
	}
	if _, ok := relativeTo(filepath.Join(l.Root, ".git"), path); ok {
		return PathMetadata
	}
	if rel, ok := relativeTo(l.CommonDir, path); ok {
		if isSharedBranchPath(rel) {
			return PathBranch
		}
		if path == l.ExcludeFile() {
			return PathMetadata
		}
		return PathForeign
	}
	return PathOutside
}

// IsIgnoreConfig reports whether a change at path can change Git's ignore
// decisions for this working tree: a .gitignore file, the .git entry, or the
// shared info/exclude file.
func (l Layout) IsIgnoreConfig(path string) bool {
	base := filepath.Base(path)
	return base == ".gitignore" || base == ".git" || path == l.ExcludeFile()
}

// MetadataDirs lists the Git directories a watcher must watch, without
// recursion, to see the changes Classify reports. Directories that do not
// exist are left out, except GitDir.
func (l Layout) MetadataDirs() []string {
	dirs := []string{l.GitDir}
	candidates := []string{filepath.Join(l.GitDir, "refs"), filepath.Join(l.CommonDir, "refs", "heads")}
	if l.CommonDir != l.GitDir {
		candidates = append(candidates, l.CommonDir, filepath.Join(l.CommonDir, "info"))
	}
	for _, dir := range candidates {
		if info, err := os.Stat(dir); err == nil && info.IsDir() {
			dirs = append(dirs, dir)
		}
	}
	return dirs
}

// ExcludeFile is the repository-local exclude file shared by all worktrees.
func (l Layout) ExcludeFile() string {
	return filepath.Join(l.CommonDir, "info", "exclude")
}

// isSharedBranchPath reports whether rel, relative to the common dir, is a
// branch ref or packed-refs.
func isSharedBranchPath(rel string) bool {
	return rel == "packed-refs" || rel == "refs/heads" || strings.HasPrefix(rel, "refs/heads/")
}

// relativeTo returns path relative to dir, slash-separated, when path is dir
// or inside it.
func relativeTo(dir string, path string) (string, bool) {
	if path == dir {
		return ".", true
	}
	if !strings.HasPrefix(path, dir+string(filepath.Separator)) {
		return "", false
	}
	return filepath.ToSlash(path[len(dir)+1:]), true
}

// readGitDirFile resolves the "gitdir: <path>" line of a linked worktree's
// .git file. The target must exist.
func readGitDirFile(root string, entry string) (string, bool) {
	content, err := os.ReadFile(entry)
	if err != nil {
		return "", false
	}
	gitDir, ok := strings.CutPrefix(strings.TrimSpace(string(content)), "gitdir: ")
	if !ok {
		return "", false
	}
	if !filepath.IsAbs(gitDir) {
		gitDir = filepath.Join(root, gitDir)
	}
	gitDir = filepath.Clean(gitDir)
	if _, err := os.Stat(gitDir); err != nil {
		return "", false
	}
	return gitDir, true
}

// readCommonDir resolves GitDir/commondir, which Git writes in every linked
// worktree. Without it the GitDir is its own common dir.
func readCommonDir(gitDir string) string {
	content, err := os.ReadFile(filepath.Join(gitDir, "commondir"))
	if err != nil {
		return gitDir
	}
	commonDir := strings.TrimSpace(string(content))
	if commonDir == "" {
		return gitDir
	}
	if !filepath.IsAbs(commonDir) {
		commonDir = filepath.Join(gitDir, commonDir)
	}
	return filepath.Clean(commonDir)
}

// SSHCommand returns the core.sshCommand Git has for root, or "" without one.
func (c *Client) SSHCommand(ctx context.Context, root string) (string, error) {
	out, err := c.runReadCommand(ctx, root, "", true, "config", "--get", "core.sshCommand")
	return strings.TrimSpace(out), err
}

// HooksDir returns the folder Git runs root's hooks from: core.hooksPath when
// it is set, else the hooks folder of the shared Git directory.
func (c *Client) HooksDir(ctx context.Context, root string) (string, error) {
	out, err := c.runReadCommand(ctx, root, "", false, "rev-parse", "--git-path", "hooks")
	if err != nil {
		return "", err
	}
	dir := strings.TrimSuffix(out, "\n")
	if !filepath.IsAbs(dir) {
		dir = filepath.Join(root, dir)
	}
	return dir, nil
}
