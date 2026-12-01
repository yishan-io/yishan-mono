package github

import "time"

const pullRequestCacheTTL = 30 * time.Second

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

type branchPullRequestCacheEntry struct {
	data BranchPullRequestStatus
	at   time.Time
}
