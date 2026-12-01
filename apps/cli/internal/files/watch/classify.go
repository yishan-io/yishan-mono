package watch

import (
	"path/filepath"
	"strings"
	"time"
	"yishan/apps/cli/internal/git"
)

func (w *rootWatcher) handleChangedPath(changedPath string) {
	if !w.canNotify() || time.Now().Before(w.readyAt) {
		return
	}

	w.clearIgnoreCacheIfNeeded(changedPath)

	switch kind := w.layout.Classify(changedPath); kind {
	case git.PathForeign:
		return
	case git.PathMetadata, git.PathBranch:
		if !strings.HasSuffix(changedPath, ".lock") {
			w.scheduleGitEmit(kind == git.PathBranch)
		}
		return
	}

	if relPath, ok := w.linkRelativePath(changedPath); ok {
		w.scheduleFileEmit(relPath)
		return
	}

	if !w.shouldDescendDir(changedPath) {
		return
	}

	relPath := w.relativePath(changedPath)
	if w.shouldAlwaysWatchRelativePath(relPath) {
		w.scheduleFileEmit(relPath)
		return
	}
	w.enqueueOrdinaryPath(relPath)
}

func (w *rootWatcher) linkRelativePath(changedPath string) (string, bool) {
	if w.linkTarget == "" {
		return "", false
	}
	if changedPath != w.linkTarget && !strings.HasPrefix(changedPath, w.linkTarget+string(filepath.Separator)) {
		return "", false
	}

	relPath, err := filepath.Rel(w.linkTarget, changedPath)
	if err != nil {
		relPath = filepath.Base(changedPath)
	}
	if relPath == "." {
		relPath = ""
	}
	return filepath.ToSlash(filepath.Join(w.linkName, relPath)), true
}

func (w *rootWatcher) relativePath(changedPath string) string {
	relPath, err := filepath.Rel(w.path, changedPath)
	if err != nil {
		return filepath.ToSlash(changedPath)
	}
	if relPath == "." {
		return ""
	}
	return filepath.ToSlash(relPath)
}

func (w *rootWatcher) shouldWatchDir(path string) bool {
	if !w.shouldDescendDir(path) {
		return false
	}

	relPath := w.relativePath(path)
	if relPath == "" || w.shouldAlwaysWatchRelativePath(relPath) {
		return true
	}

	return !w.isGitIgnoredPath(relPath)
}

func (w *rootWatcher) shouldDescendDir(path string) bool {
	relPath, err := filepath.Rel(w.path, path)
	if err != nil {
		return false
	}
	if relPath == "." {
		return true
	}

	parts := strings.Split(filepath.Clean(relPath), string(filepath.Separator))
	for index, part := range parts {
		if w.linkName != "" && part == w.linkName {
			return true
		}
		switch part {
		case ".git":
			if index == 0 {
				return false
			}
		case "node_modules", "dist", "build":
			return false
		case "objects":
			if index > 0 && parts[index-1] == ".git" {
				return false
			}
		}
	}

	return true
}

func (w *rootWatcher) clearIgnoreCacheIfNeeded(changedPath string) {
	if !w.layout.IsIgnoreConfig(changedPath) {
		return
	}

	w.mu.Lock()
	if w.isClosed {
		w.mu.Unlock()
		return
	}
	w.ignoreGeneration++
	w.ignoredPaths = make(map[string]bool)
	w.gitIgnoreUsable = nil
	w.mu.Unlock()
}

func (w *rootWatcher) shouldAlwaysWatchRelativePath(relativePath string) bool {
	for part := range strings.SplitSeq(relativePath, "/") {
		if w.linkName != "" && part == w.linkName {
			return true
		}
	}

	return false
}
