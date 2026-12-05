package config

import (
	"path/filepath"
	"strings"
)

// homeNamePrefix starts the name of a home beside the default one, such as
// the development app's ~/.yishan-dev.
const homeNamePrefix = DirName + "-"

// ContextDirName is the name of the per-project context link in each worktree,
// pointing into the home's contexts directory. A home named ~/.yishan-<name>
// links .<name>-context, so the development home links the user's own clones
// beside the default home's .my-context instead of fighting over one link.
// Any other home links .my-context.
func ContextDirName() string {
	yishanHome, err := HomeDir()
	if err != nil {
		return DefaultContextDirName
	}
	name, ok := strings.CutPrefix(filepath.Base(yishanHome), homeNamePrefix)
	if !ok || name == "" || strings.ContainsAny(name, `/\.`) {
		return DefaultContextDirName
	}
	return "." + name + "-context"
}

// LinksOutsideHome reports whether the home links context into directories
// outside it, such as the user's own clones. The default home does, and so
// does a home with a link name of its own; another home sharing .my-context
// would fight the default home over those links, so it links only its own
// worktrees.
func LinksOutsideHome() bool {
	return IsDefaultHome() || ContextDirName() != DefaultContextDirName
}
