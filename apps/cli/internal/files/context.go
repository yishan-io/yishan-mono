package files

import (
	"os"
)

func fileInfoForDirectoryEntry(entry os.DirEntry, fullPath string) (os.FileInfo, bool, error) {
	if entry.Name() != ContextLinkName {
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

// ContextLinkName is the symlink directory created inside each worktree that
// points to the shared .my-context directory. It mirrors the workspace package
// constant so the file service does not import the workspace domain (which
// would create an import cycle through the instance registry).
const ContextLinkName = ".my-context"
