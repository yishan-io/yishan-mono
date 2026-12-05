package files

import (
	"os"
	"sync/atomic"
)

func fileInfoForDirectoryEntry(entry os.DirEntry, fullPath string) (os.FileInfo, bool, error) {
	if entry.Name() != ContextLinkName() {
		info, err := entry.Info()
		if err != nil {
			return nil, false, err
		}
		return info, entry.IsDir(), nil
	}
	return contextPathFileInfo(fullPath)
}

func contextPathFileInfo(fullPath string) (os.FileInfo, bool, error) {
	info, err := os.Stat(fullPath)
	if err == nil {
		return info, info.IsDir(), nil
	}

	info, infoErr := os.Lstat(fullPath)
	if infoErr != nil {
		return nil, false, infoErr
	}
	return info, info.IsDir(), nil
}

// DefaultContextLinkName is the default home's context link.
const DefaultContextLinkName = ".my-context"

var contextLinkName atomic.Pointer[string]

// ContextLinkName is the symlink inside each worktree that points to the
// project's shared context directory: DefaultContextLinkName unless the
// daemon set its home's name with SetContextLinkName.
func ContextLinkName() string {
	if name := contextLinkName.Load(); name != nil {
		return *name
	}
	return DefaultContextLinkName
}

// SetContextLinkName sets the home's context link name (workspace.
// ContextLinkName), once at start before any listing; the package does not
// read the Yishan home itself.
func SetContextLinkName(name string) {
	contextLinkName.Store(&name)
}
