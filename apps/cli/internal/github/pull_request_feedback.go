package github

import (
	"context"
	_ "embed"
	"encoding/json"
	"strconv"
	"strings"
)

//go:embed pull_request_feedback.graphql
var pullRequestFeedbackQuery string

// Bounds on what one feedback read hands to an agent.
const (
	maxDiffHunkLines   = 12
	maxCommentBodyRune = 4000
)

// PullRequestFeedback is what is still open on a pull request for its author:
// its unresolved review threads and the reviews that request changes.
type PullRequestFeedback struct {
	NameWithOwner string `json:"nameWithOwner"`
	Number        int    `json:"number"`
	Title         string `json:"title,omitempty"`
	URL           string `json:"url,omitempty"`
	HeadRefName   string `json:"headRefName,omitempty"`
	HeadSHA       string `json:"headSha,omitempty"`
	// ReviewThreads are the unresolved review threads, oldest first.
	ReviewThreads []ReviewThread `json:"reviewThreads"`
	// ChangeRequests are the reviewers' latest reviews where that review
	// requests changes and says why.
	ChangeRequests []ChangeRequest `json:"changeRequests"`
	// FailedChecks are the head commit's failed checks; their logs are read
	// apart (see JobLog).
	FailedChecks []FailedCheck `json:"failedChecks"`
}

// ReviewThread is an unresolved conversation on a line of the diff.
type ReviewThread struct {
	Path string `json:"path"`
	// Line is the line the thread is on now; 0 when the change moved it away
	// (see IsOutdated) or the thread is on the whole file.
	Line       int  `json:"line,omitempty"`
	StartLine  int  `json:"startLine,omitempty"`
	IsOutdated bool `json:"isOutdated,omitempty"`
	// DiffHunk is the end of the diff the first comment was made on.
	DiffHunk string          `json:"diffHunk,omitempty"`
	URL      string          `json:"url,omitempty"`
	Comments []ReviewComment `json:"comments"`
}

// ReviewComment is one comment of a review thread.
type ReviewComment struct {
	Author    string `json:"author"`
	Body      string `json:"body"`
	CreatedAt string `json:"createdAt,omitempty"`
}

// ChangeRequest is a review that requests changes.
type ChangeRequest struct {
	Author      string `json:"author"`
	Body        string `json:"body"`
	URL         string `json:"url,omitempty"`
	SubmittedAt string `json:"submittedAt,omitempty"`
}

type graphQLFeedbackData struct {
	Repository *struct {
		PullRequest *graphQLFeedbackPullRequest `json:"pullRequest"`
	} `json:"repository"`
}

type graphQLFeedbackPullRequest struct {
	Number        int                                 `json:"number"`
	Title         string                              `json:"title"`
	URL           string                              `json:"url"`
	HeadRefName   string                              `json:"headRefName"`
	HeadRefOID    string                              `json:"headRefOid"`
	Repository    graphQLRepository                   `json:"repository"`
	ReviewThreads graphQLNodes[graphQLFeedbackThread] `json:"reviewThreads"`
	LatestReviews graphQLNodes[graphQLFeedbackReview] `json:"latestReviews"`
	Commits       graphQLNodes[graphQLFeedbackCommit] `json:"commits"`
}

type graphQLAuthor struct {
	Login string `json:"login"`
}

type graphQLFeedbackThread struct {
	IsResolved bool   `json:"isResolved"`
	IsOutdated bool   `json:"isOutdated"`
	Path       string `json:"path"`
	Line       int    `json:"line"`
	StartLine  int    `json:"startLine"`
	Comments   graphQLNodes[struct {
		Author    *graphQLAuthor `json:"author"`
		Body      string         `json:"body"`
		URL       string         `json:"url"`
		DiffHunk  string         `json:"diffHunk"`
		CreatedAt string         `json:"createdAt"`
	}] `json:"comments"`
}

type graphQLFeedbackReview struct {
	Author      *graphQLAuthor `json:"author"`
	State       string         `json:"state"`
	Body        string         `json:"body"`
	URL         string         `json:"url"`
	SubmittedAt string         `json:"submittedAt"`
}

// PullRequestFeedback reads what is open on pull request number of
// nameWithOwner ("owner/name"), running gh in root.
func (c *Client) PullRequestFeedback(
	ctx context.Context, root string, nameWithOwner string, number int,
) (PullRequestFeedback, error) {
	variables, err := repositoryVariables(nameWithOwner)
	if err != nil {
		return PullRequestFeedback{}, err
	}
	variables = append(variables, graphQLVariable{Name: "number", Value: strconv.Itoa(number), IsNumber: true})
	response, err := c.runGraphQL(ctx, root, pullRequestFeedbackQuery, variables)
	if err != nil {
		return PullRequestFeedback{}, err
	}
	if failure := graphQLFailure(response.Errors); failure != nil {
		return PullRequestFeedback{}, failure
	}
	return decodePullRequestFeedback(response.Data, nameWithOwner, number)
}

func decodePullRequestFeedback(data json.RawMessage, nameWithOwner string, number int) (PullRequestFeedback, error) {
	var decoded graphQLFeedbackData
	if err := json.Unmarshal(data, &decoded); err != nil {
		return PullRequestFeedback{}, &Failure{
			Kind:    FailureOther,
			Message: "failed to parse the GitHub GraphQL response",
		}
	}
	if decoded.Repository == nil || decoded.Repository.PullRequest == nil {
		return PullRequestFeedback{}, &Failure{
			Kind:    FailureNotFound,
			Message: "pull request not found: " + nameWithOwner + "#" + strconv.Itoa(number),
		}
	}
	return decoded.Repository.PullRequest.toFeedback(), nil
}

func (pr *graphQLFeedbackPullRequest) toFeedback() PullRequestFeedback {
	feedback := PullRequestFeedback{
		NameWithOwner:  pr.Repository.NameWithOwner,
		Number:         pr.Number,
		Title:          pr.Title,
		URL:            pr.URL,
		HeadRefName:    pr.HeadRefName,
		HeadSHA:        pr.HeadRefOID,
		ReviewThreads:  []ReviewThread{},
		ChangeRequests: []ChangeRequest{},
		FailedChecks:   failedChecks(pr.Commits),
	}
	for _, thread := range pr.ReviewThreads.Nodes {
		if !thread.IsResolved && len(thread.Comments.Nodes) > 0 {
			feedback.ReviewThreads = append(feedback.ReviewThreads, thread.toReviewThread())
		}
	}
	for _, review := range pr.LatestReviews.Nodes {
		if review.State == "CHANGES_REQUESTED" && strings.TrimSpace(review.Body) != "" {
			feedback.ChangeRequests = append(feedback.ChangeRequests, ChangeRequest{
				Author:      review.Author.name(),
				Body:        clip(review.Body),
				URL:         review.URL,
				SubmittedAt: review.SubmittedAt,
			})
		}
	}
	return feedback
}

func (thread graphQLFeedbackThread) toReviewThread() ReviewThread {
	first := thread.Comments.Nodes[0]
	converted := ReviewThread{
		Path: thread.Path, Line: thread.Line, StartLine: thread.StartLine, IsOutdated: thread.IsOutdated,
		DiffHunk: lastLines(first.DiffHunk, maxDiffHunkLines), URL: first.URL,
	}
	for _, comment := range thread.Comments.Nodes {
		converted.Comments = append(converted.Comments, ReviewComment{
			Author: comment.Author.name(), Body: clip(comment.Body), CreatedAt: comment.CreatedAt,
		})
	}
	return converted
}

// name is the author's login; a deleted account has none.
func (author *graphQLAuthor) name() string {
	if author == nil || author.Login == "" {
		return "ghost"
	}
	return author.Login
}

// clip shortens text to maxCommentBodyRune runes.
func clip(text string) string {
	runes := []rune(strings.TrimSpace(text))
	if len(runes) <= maxCommentBodyRune {
		return string(runes)
	}
	return string(runes[:maxCommentBodyRune]) + "…"
}

// lastLines keeps the last n lines of text.
func lastLines(text string, n int) string {
	lines := strings.Split(strings.TrimRight(text, "\n"), "\n")
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, "\n")
}
