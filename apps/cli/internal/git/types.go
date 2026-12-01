package git

import "time"

const listChangesTimeout = 15 * time.Second
const branchDiffSummaryTimeout = 10 * time.Second
const fetchTimeout = 30 * time.Second
const branchCacheTTL = 30 * time.Second
const branchPullRequestCacheTTL = 30 * time.Second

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

type BranchPullRequestStatus struct {
	Found          bool                    `json:"found"`
	Branch         string                  `json:"branch"`
	Number         int                     `json:"number,omitempty"`
	Title          string                  `json:"title,omitempty"`
	URL            string                  `json:"url,omitempty"`
	State          string                  `json:"state,omitempty"`
	ReviewDecision string                  `json:"reviewDecision,omitempty"`
	IsDraft        bool                    `json:"isDraft,omitempty"`
	MergedAt       string                  `json:"mergedAt,omitempty"`
	HeadRefName    string                  `json:"headRefName,omitempty"`
	BaseRefName    string                  `json:"baseRefName,omitempty"`
	Checks         []PullRequestCheck      `json:"checks,omitempty"`
	Deployments    []PullRequestDeployment `json:"deployments,omitempty"`
}

type PullRequestCheck struct {
	Name        string `json:"name"`
	Workflow    string `json:"workflow,omitempty"`
	State       string `json:"state"`
	Description string `json:"description,omitempty"`
	URL         string `json:"url,omitempty"`
}

type PullRequestDeployment struct {
	ID              int64  `json:"id"`
	Environment     string `json:"environment,omitempty"`
	State           string `json:"state,omitempty"`
	Description     string `json:"description,omitempty"`
	EnvironmentURL  string `json:"environmentUrl,omitempty"`
	CreatedAt       string `json:"createdAt,omitempty"`
	UpdatedAt       string `json:"updatedAt,omitempty"`
	OriginalPayload string `json:"originalPayload,omitempty"`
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
}

type branchCacheEntry struct {
	data BranchList
	at   time.Time
}

type branchPullRequestCacheEntry struct {
	data BranchPullRequestStatus
	at   time.Time
}
