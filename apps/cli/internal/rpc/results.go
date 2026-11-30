package rpc

// Small acknowledgement results. Each is the exact JSON object the method
// returned before it had a typed result.

// OKResult is the result of mutations that only report success.
type OKResult struct {
	OK bool `json:"ok"`
}

// GitOutputResult carries the command output of a git or gh operation.
type GitOutputResult struct {
	Output string `json:"output"`
}

// GitTrackResult is the result of git.track.
type GitTrackResult struct {
	Tracked bool `json:"tracked"`
}

// GitUnstageResult is the result of git.unstage.
type GitUnstageResult struct {
	Unstaged bool `json:"unstaged"`
}

// GitRevertResult is the result of git.revert.
type GitRevertResult struct {
	Reverted bool `json:"reverted"`
}

// GitRenameBranchResult is the result of git.renameBranch.
type GitRenameBranchResult struct {
	Renamed bool `json:"renamed"`
}

// GitRemovedResult is the result of git.removeBranch and git.worktree.remove.
type GitRemovedResult struct {
	Removed bool `json:"removed"`
}

// GitWorktreeCreateResult is the result of git.worktree.create.
type GitWorktreeCreateResult struct {
	Created bool `json:"created"`
}
