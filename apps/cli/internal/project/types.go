package project

import "errors"

// ErrNotFound reports a missing local project.
var ErrNotFound = errors.New("project not found")

// ErrConflict reports a local uniqueness violation: the task prefix or
// the repository is already used by another project in the organization.
var ErrConflict = errors.New("project conflicts with an existing project")

// Source types of a project. A git project has a remote repository; a
// git-local project is a git checkout without one; a folder project is a
// plain directory without git.
const (
	SourceGit      = "git"
	SourceGitLocal = "git-local"
	SourceFolder   = "folder"
)

// Command is a named shell command configured for a project.
type Command struct {
	Name    string `json:"name"`
	Command string `json:"command"`
}

// Project is the daemon-owned local project record.
type Project struct {
	ID             string    `json:"id"`
	Name           string    `json:"name"`
	TaskPrefix     *string   `json:"taskPrefix"`
	SourceType     string    `json:"sourceType"`
	RepoProvider   *string   `json:"repoProvider,omitempty"`
	RepoURL        *string   `json:"repoUrl,omitempty"`
	RepoKey        *string   `json:"repoKey,omitempty"`
	Icon           string    `json:"icon"`
	Color          string    `json:"color"`
	SetupScript    string    `json:"setupScript"`
	PostScript     string    `json:"postScript"`
	Commands       []Command `json:"commands"`
	ContextEnabled bool      `json:"contextEnabled"`
	// Hidden projects stay listed but are left out of the navigator.
	Hidden    bool   `json:"hidden"`
	CreatedAt string `json:"createdAt"`
	UpdatedAt string `json:"updatedAt"`
}

// IsGit reports whether the project is a git checkout and so can have
// worktrees, branches and pull requests.
func (p Project) IsGit() bool {
	return p.SourceType != SourceFolder
}

// Update lists the mutable project fields; nil leaves a field as is.
type Update struct {
	Name           *string
	Icon           *string
	Color          *string
	SetupScript    *string
	PostScript     *string
	Commands       *[]Command
	ContextEnabled *bool
	TaskPrefix     *string
	SourceType     *string
	RepoProvider   *string
	RepoURL        *string
	RepoKey        *string
	Hidden         *bool
}

// PrimaryWorkspaceInput is the host-local primary checkout of a project.
type PrimaryWorkspaceInput struct {
	ID        string
	NodeID    string
	LocalPath string
}
