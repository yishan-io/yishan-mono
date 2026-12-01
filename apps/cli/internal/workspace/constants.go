package workspace

import "yishan/apps/cli/internal/platform/config"

// ContextLinkName is the symlink directory created inside each worktree that
// points to the shared .my-context directory.
const ContextLinkName = config.ContextDirName
