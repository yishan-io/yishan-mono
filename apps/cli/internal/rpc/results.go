package rpc

import (
	"yishan/apps/cli/internal/files"
)

// Small acknowledgement results. Each is the exact JSON object the method
// returned before it had a typed result.

// OKResult is the result of mutations that only report success.
type OKResult struct {
	OK bool `json:"ok"`
}

// AddedResult acknowledges adding a managed resource.
type AddedResult struct {
	Added bool `json:"added"`
}

// RemovedResult acknowledges removing a managed resource.
type RemovedResult struct {
	Removed bool `json:"removed"`
}

// UpdatedResult acknowledges updating a managed resource.
type UpdatedResult struct {
	Updated bool `json:"updated"`
}

// InstalledResult acknowledges installing a managed resource.
type InstalledResult struct {
	Installed bool `json:"installed"`
}

// CreatedResult acknowledges creating a managed resource.
type CreatedResult struct {
	Created bool `json:"created"`
}

// RestoredResult acknowledges restoring a managed resource.
type RestoredResult struct {
	Restored bool `json:"restored"`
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

// WorkspaceCreateResult is the result of workspace.create: the request was
// accepted; the worktree arrives with the create-completed event.
type WorkspaceCreateResult struct {
	ID            string `json:"id"`
	Status        string `json:"status"`
	WorkspaceName string `json:"workspaceName"`
	Branch        string `json:"branch"`
}

// WorkspaceClosedRef names the workspace workspace.close acted on.
type WorkspaceClosedRef struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

// WorkspaceCloseResult is the result of workspace.close. TerminalCleanupErrors
// lists processes the daemon could not stop; it is absent when every one stopped.
type WorkspaceCloseResult struct {
	Workspace             WorkspaceClosedRef `json:"workspace"`
	WorkspaceID           string             `json:"workspaceId"`
	TerminalCleanupErrors []string           `json:"terminalCleanupErrors,omitempty"`
}

// WorkspaceRenameResult is the result of workspace.rename.
type WorkspaceRenameResult struct {
	Renamed bool `json:"renamed"`
}

// FileReadResult is the result of file.read.
type FileReadResult struct {
	Content string `json:"content"`
}

// FileDeleteResult is the result of file.delete.
type FileDeleteResult struct {
	Deleted bool `json:"deleted"`
}

// FileMoveResult is the result of file.move.
type FileMoveResult struct {
	Moved bool `json:"moved"`
}

// FileMkdirResult is the result of file.mkdir.
type FileMkdirResult struct {
	Created bool `json:"created"`
}

// FileListResult is the result of file.list. IsFresh is filled only when the
// request asked for freshness (includeFreshness): the listing then joins the
// running scan without waiting for a quiet tree and reports whether it is
// current. Without it the daemon waits for a settled listing, so freshness is
// not a fact worth reporting.
type FileListResult struct {
	Files   []files.FileEntry `json:"files"`
	IsFresh *bool             `json:"isFresh,omitempty"`
}
