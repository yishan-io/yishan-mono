package github

import "strings"

// graphQLPullRequest is a pull request as PullRequestFields
// (pull_request_fields.graphql) selects it.
type graphQLPullRequest struct {
	Number            int                         `json:"number"`
	Title             string                      `json:"title"`
	URL               string                      `json:"url"`
	State             string                      `json:"state"`
	IsDraft           bool                        `json:"isDraft"`
	ReviewDecision    string                      `json:"reviewDecision"`
	Mergeable         string                      `json:"mergeable"`
	MergeStateStatus  string                      `json:"mergeStateStatus"`
	MergedAt          string                      `json:"mergedAt"`
	HeadRefName       string                      `json:"headRefName"`
	BaseRefName       string                      `json:"baseRefName"`
	HeadRefOID        string                      `json:"headRefOid"`
	IsCrossRepository bool                        `json:"isCrossRepository"`
	HeadRepository    *graphQLRepository          `json:"headRepository"`
	Repository        *graphQLRepository          `json:"repository"`
	ReviewThreads     graphQLNodes[graphQLThread] `json:"reviewThreads"`
	Comments          struct {
		TotalCount int `json:"totalCount"`
	} `json:"comments"`
	LatestReviews graphQLNodes[graphQLReview]     `json:"latestReviews"`
	Commits       graphQLNodes[graphQLCommitNode] `json:"commits"`
}

type graphQLNodes[T any] struct {
	Nodes []T `json:"nodes"`
}

type graphQLRepository struct {
	NameWithOwner string `json:"nameWithOwner"`
}

type graphQLThread struct {
	IsResolved bool `json:"isResolved"`
}

type graphQLReview struct {
	Author *struct {
		Login string `json:"login"`
	} `json:"author"`
	State       string `json:"state"`
	SubmittedAt string `json:"submittedAt"`
}

type graphQLCommitNode struct {
	Commit graphQLCommit `json:"commit"`
}

type graphQLCommit struct {
	StatusCheckRollup *struct {
		Contexts graphQLNodes[graphQLCheckContext] `json:"contexts"`
	} `json:"statusCheckRollup"`
	Deployments graphQLNodes[graphQLDeployment] `json:"deployments"`
}

// graphQLCheckContext is a CheckRun or a StatusContext of the status rollup.
type graphQLCheckContext struct {
	TypeName   string `json:"__typename"`
	Name       string `json:"name"`
	Status     string `json:"status"`
	Conclusion string `json:"conclusion"`
	Title      string `json:"title"`
	DetailsURL string `json:"detailsUrl"`
	DatabaseID int64  `json:"databaseId"`
	CheckSuite *struct {
		WorkflowRun *struct {
			Workflow struct {
				Name string `json:"name"`
			} `json:"workflow"`
		} `json:"workflowRun"`
	} `json:"checkSuite"`
	Context     string `json:"context"`
	State       string `json:"state"`
	Description string `json:"description"`
	TargetURL   string `json:"targetUrl"`
}

type graphQLDeployment struct {
	DatabaseID   int64  `json:"databaseId"`
	Environment  string `json:"environment"`
	Description  string `json:"description"`
	Payload      string `json:"payload"`
	CreatedAt    string `json:"createdAt"`
	UpdatedAt    string `json:"updatedAt"`
	LatestStatus *struct {
		State          string `json:"state"`
		Description    string `json:"description"`
		EnvironmentURL string `json:"environmentUrl"`
	} `json:"latestStatus"`
}

// headIsIn reports whether the pull request's head branch lives in
// headRepository ("owner/name"); an empty headRepository accepts only pull
// requests opened from the base repository itself.
func (pr graphQLPullRequest) headIsIn(headRepository string) bool {
	if headRepository == "" {
		return !pr.IsCrossRepository
	}
	return pr.HeadRepository != nil && strings.EqualFold(pr.HeadRepository.NameWithOwner, headRepository)
}

func (pr graphQLPullRequest) toStatus() BranchPullRequestStatus {
	status := BranchPullRequestStatus{
		Found: true, Branch: pr.HeadRefName, Number: pr.Number, Title: pr.Title, URL: pr.URL,
		State: pr.State, ReviewDecision: pr.ReviewDecision, IsDraft: pr.IsDraft, MergedAt: pr.MergedAt,
		HeadRefName: pr.HeadRefName, BaseRefName: pr.BaseRefName, HeadSHA: pr.HeadRefOID,
		Mergeable: pr.Mergeable, MergeStateStatus: pr.MergeStateStatus, CommentCount: pr.Comments.TotalCount,
		LatestReviews: pr.reviews(), Checks: []PullRequestCheck{}, Deployments: []PullRequestDeployment{},
	}
	if pr.Repository != nil {
		status.NameWithOwner = pr.Repository.NameWithOwner
	}
	for _, reviewThread := range pr.ReviewThreads.Nodes {
		if !reviewThread.IsResolved {
			status.UnresolvedReviewThreads++
		}
	}
	if len(pr.Commits.Nodes) > 0 {
		commit := pr.Commits.Nodes[0].Commit
		status.Checks = commit.checks()
		status.Deployments = commit.deployments()
	}
	return status
}

func (pr graphQLPullRequest) reviews() []PullRequestReview {
	reviews := make([]PullRequestReview, 0, len(pr.LatestReviews.Nodes))
	for _, review := range pr.LatestReviews.Nodes {
		author := ""
		if review.Author != nil {
			author = review.Author.Login
		}
		reviews = append(reviews, PullRequestReview{
			Author: author, State: review.State, SubmittedAt: review.SubmittedAt,
		})
	}
	return reviews
}

// checks lists the rollup's check runs and commit statuses. A check run that
// has not concluded reports its status (QUEUED, IN_PROGRESS, ...). A job run
// again for the same commit (another pull request of the branch, a re-run)
// is listed once, by its latest run.
func (commit graphQLCommit) checks() []PullRequestCheck {
	if commit.StatusCheckRollup == nil {
		return []PullRequestCheck{}
	}
	checks := make([]PullRequestCheck, 0, len(commit.StatusCheckRollup.Contexts.Nodes))
	for _, context := range commit.StatusCheckRollup.Contexts.Nodes {
		if context.TypeName == "StatusContext" {
			checks = append(checks, PullRequestCheck{
				Name: context.Context, State: context.State, Description: context.Description, URL: context.TargetURL,
			})
			continue
		}
		check := PullRequestCheck{Name: context.Name, State: context.Conclusion, Description: context.Title,
			URL: context.DetailsURL}
		if check.State == "" {
			check.State = context.Status
		}
		if context.CheckSuite != nil && context.CheckSuite.WorkflowRun != nil {
			check.Workflow = context.CheckSuite.WorkflowRun.Workflow.Name
			check.JobID = context.DatabaseID
		}
		checks = append(checks, check)
	}
	return latestRuns(checks, func(check PullRequestCheck) (string, int64) {
		return check.Workflow + "\x00" + check.Name, check.JobID
	})
}

// latestRuns keeps, of the GitHub Actions jobs with the same workflow and
// name, the latest run (the highest job id), where the first one was listed.
// Items without a job id are kept.
func latestRuns[T any](items []T, jobOf func(T) (string, int64)) []T {
	kept := make([]T, 0, len(items))
	at := map[string]int{}
	for _, item := range items {
		name, jobID := jobOf(item)
		if jobID == 0 {
			kept = append(kept, item)
			continue
		}
		index, seen := at[name]
		if !seen {
			at[name] = len(kept)
			kept = append(kept, item)
			continue
		}
		if _, keptID := jobOf(kept[index]); jobID > keptID {
			kept[index] = item
		}
	}
	return kept
}

// deployments lists the head commit's deployments with their latest status;
// states are lower-cased as the REST API reports them.
func (commit graphQLCommit) deployments() []PullRequestDeployment {
	deployments := make([]PullRequestDeployment, 0, len(commit.Deployments.Nodes))
	for _, node := range commit.Deployments.Nodes {
		deployment := PullRequestDeployment{
			ID: node.DatabaseID, Environment: node.Environment, Description: node.Description,
			CreatedAt: node.CreatedAt, UpdatedAt: node.UpdatedAt, OriginalPayload: node.Payload,
		}
		if node.LatestStatus != nil {
			deployment.State = strings.ToLower(node.LatestStatus.State)
			deployment.EnvironmentURL = node.LatestStatus.EnvironmentURL
			if node.LatestStatus.Description != "" {
				deployment.Description = node.LatestStatus.Description
			}
		}
		deployments = append(deployments, deployment)
	}
	return deployments
}
