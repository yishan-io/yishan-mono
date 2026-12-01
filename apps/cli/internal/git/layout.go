package git

import (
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

// ExcludeFile is the repository-local exclude file shared by all worktrees.
func (l Layout) ExcludeFile() string {
	return filepath.Join(l.CommonDir, "info", "exclude")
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
