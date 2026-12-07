package github

import "time"

const pullRequestCacheTTL = 30 * time.Second

// BranchPullRequestStatus is what GitHub says about one pull request; Found
// is false when the lookup matched none.
type BranchPullRequestStatus struct {
	Found  bool   `json:"found"`
	Branch string `json:"branch"`
	Number int    `json:"number,omitempty"`
	// NameWithOwner is the "owner/name" of the repository the pull request is in.
	NameWithOwner  string `json:"nameWithOwner,omitempty"`
	Title          string `json:"title,omitempty"`
	URL            string `json:"url,omitempty"`
	State          string `json:"state,omitempty"`
	ReviewDecision string `json:"reviewDecision,omitempty"`
	IsDraft        bool   `json:"isDraft,omitempty"`
	MergedAt       string `json:"mergedAt,omitempty"`
	HeadRefName    string `json:"headRefName,omitempty"`
	BaseRefName    string `json:"baseRefName,omitempty"`
	// HeadSHA is the head commit, whose checks and deployments are reported.
	HeadSHA string `json:"headSha,omitempty"`
	// Mergeable is MERGEABLE, CONFLICTING or UNKNOWN (GitHub computes it lazily).
	Mergeable string `json:"mergeable,omitempty"`
	// MergeStateStatus is GitHub's merge readiness, such as CLEAN, BEHIND,
	// BLOCKED, DIRTY or UNSTABLE.
	MergeStateStatus        string                  `json:"mergeStateStatus,omitempty"`
	UnresolvedReviewThreads int                     `json:"unresolvedReviewThreads,omitempty"`
	CommentCount            int                     `json:"commentCount,omitempty"`
	LatestReviews           []PullRequestReview     `json:"latestReviews,omitempty"`
	Checks                  []PullRequestCheck      `json:"checks,omitempty"`
	Deployments             []PullRequestDeployment `json:"deployments,omitempty"`
}

// PullRequestReview is a reviewer's latest review.
type PullRequestReview struct {
	Author      string `json:"author"`
	State       string `json:"state"`
	SubmittedAt string `json:"submittedAt,omitempty"`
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
