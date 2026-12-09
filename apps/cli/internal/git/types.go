package git

import "time"

const listChangesTimeout = 15 * time.Second

const branchDiffSummaryTimeout = 10 * time.Second

type fileChange struct {
	Path      string `json:"path"`
	Kind      string `json:"kind"`
	Additions int    `json:"additions"`
	Deletions int    `json:"deletions"`
}

type ChangesBySection struct {
	Unstaged  []fileChange `json:"unstaged"`
	Staged    []fileChange `json:"staged"`
	Untracked []fileChange `json:"untracked"`
}

type BranchStatus struct {
	HasUpstream bool `json:"hasUpstream"`
	AheadCount  int  `json:"aheadCount"`
}

type commitFile struct {
	Path    string `json:"path"`
	OldPath string `json:"oldPath,omitempty"` // populated for renames/copies
	Status  string `json:"status"`            // A, M, D, R, C, T, U, X
}

type commit struct {
	Hash         string       `json:"hash"`
	ShortHash    string       `json:"shortHash"`
	AuthorName   string       `json:"authorName"`
	CommittedAt  string       `json:"committedAt"`
	Subject      string       `json:"subject"`
	ChangedFiles []commitFile `json:"changedFiles"`
}

type CommitComparison struct {
	CurrentBranch   string       `json:"currentBranch"`
	TargetBranch    string       `json:"targetBranch"`
	AllChangedFiles []commitFile `json:"allChangedFiles"`
	Commits         []commit     `json:"commits"`
}

type BranchDiffSummary struct {
	FileCount int      `json:"fileCount"`
	Additions int      `json:"additions"`
	Deletions int      `json:"deletions"`
	Files     []string `json:"files"`
}

type DiffContent struct {
	OldContent            string `json:"oldContent"`
	NewContent            string `json:"newContent"`
	ShouldSkipDecorations bool   `json:"shouldSkipDecorations,omitempty"`
}

type BranchList struct {
	CurrentBranch    string   `json:"currentBranch"`
	Branches         []string `json:"branches"`
	LocalBranches    []string `json:"localBranches,omitempty"`
	RemoteBranches   []string `json:"remoteBranches,omitempty"`
	WorktreeBranches []string `json:"worktreeBranches,omitempty"`
}

type InspectResult struct {
	RepositoryRoot  string `json:"repositoryRoot,omitempty"`
	IsGitRepository bool   `json:"isGitRepository"`
	RemoteURL       string `json:"remoteUrl,omitempty"`
	CurrentBranch   string `json:"currentBranch,omitempty"`
	// HasCommits is false in a repository that has no commit yet, where no
	// branch exists to start a worktree from.
	HasCommits bool `json:"hasCommits,omitempty"`
}
