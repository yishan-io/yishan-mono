package workspace

// ContextLinkName is the symlink directory created inside each worktree that
// points to the shared .my-context directory. Defined here once to prevent
// silent divergence between the daemon and workspace packages.
const ContextLinkName = ".my-context"
