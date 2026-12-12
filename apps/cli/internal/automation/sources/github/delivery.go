package github

import (
	"strconv"
	"strings"

	"yishan/apps/cli/internal/automation/sources/forwarded"
)

// delivery is the part of a GitHub webhook body this source reads.
type delivery struct {
	Action     string `json:"action"`
	Repository struct {
		FullName string `json:"full_name"`
		HTMLURL  string `json:"html_url"`
	} `json:"repository"`
	Sender      user         `json:"sender"`
	PullRequest *pullRequest `json:"pull_request"`
	Issue       *issue       `json:"issue"`
	Label       *label       `json:"label"`
	Review      *review      `json:"review"`
	Comment     *comment     `json:"comment"`
	WorkflowRun *workflowRun `json:"workflow_run"`
}

type user struct {
	Login string `json:"login"`
}

type label struct {
	Name string `json:"name"`
}

type pullRequest struct {
	issue
	Merged bool `json:"merged"`
	Head   struct {
		Ref string `json:"ref"`
		// Repo is null when the fork was deleted.
		Repo *struct {
			FullName string `json:"full_name"`
		} `json:"repo"`
	} `json:"head"`
	Base struct {
		Ref string `json:"ref"`
	} `json:"base"`
}

type issue struct {
	Number  int     `json:"number"`
	HTMLURL string  `json:"html_url"`
	Title   string  `json:"title"`
	Body    string  `json:"body"`
	User    user    `json:"user"`
	Labels  []label `json:"labels"`
	// PullRequestLink is set on the issue of a pull request.
	PullRequestLink *struct{} `json:"pull_request"`
}

type review struct {
	HTMLURL string `json:"html_url"`
	Body    string `json:"body"`
	State   string `json:"state"`
	User    user   `json:"user"`
}

type comment struct {
	HTMLURL string `json:"html_url"`
	Body    string `json:"body"`
	User    user   `json:"user"`
	Path    string `json:"path"`
	// Line is null for a comment on a whole file or on outdated code.
	Line         int `json:"line"`
	OriginalLine int `json:"original_line"`
}

type workflowRun struct {
	Name           string `json:"name"`
	DisplayTitle   string `json:"display_title"`
	HTMLURL        string `json:"html_url"`
	HeadBranch     string `json:"head_branch"`
	HeadSHA        string `json:"head_sha"`
	Conclusion     string `json:"conclusion"`
	Actor          user   `json:"actor"`
	HeadRepository struct {
		FullName string `json:"full_name"`
	} `json:"head_repository"`
	PullRequests []struct {
		Number int `json:"number"`
	} `json:"pull_requests"`
}

// mappedEvent is a delivery as an event of this source.
type mappedEvent struct {
	eventType string
	// subject is the URL of the pull request, the issue or the workflow run.
	subject string
	sender  string
	// payload has the {{event.x}} variables of the type: keep it in step with
	// the trigger catalog in internal/automation.
	payload map[string]any
	// ownBranch is the branch the event is about when it is in the repository
	// itself and not in a fork; "" when that is not known.
	ownBranch   string
	pullRequest int
}

// eventOf maps a delivery to an event. It reports false for a delivery that
// has no event type here.
func eventOf(name string, body delivery) (mappedEvent, bool) {
	var mapped mappedEvent
	isMapped := false
	switch name {
	case "pull_request":
		mapped, isMapped = pullRequestEvent(body)
	case "pull_request_review":
		mapped, isMapped = reviewEvent(body)
	case "pull_request_review_comment":
		mapped, isMapped = reviewCommentEvent(body)
	case "issue_comment":
		mapped, isMapped = commentEvent(body)
	case "issues":
		mapped, isMapped = issueEvent(body)
	case "workflow_run":
		mapped, isMapped = failedRunEvent(body)
	}
	if !isMapped {
		return mappedEvent{}, false
	}
	mapped.sender = body.Sender.Login
	mapped.payload["repo"], mapped.payload["sender"] = body.Repository.FullName, mapped.sender
	return mapped, true
}

func pullRequestEvent(body delivery) (mappedEvent, bool) {
	if body.PullRequest == nil {
		return mappedEvent{}, false
	}
	switch {
	case body.Action == "opened" || body.Action == "reopened" || body.Action == "ready_for_review":
		return onPullRequest(TypePROpened, body), true
	case body.Action == "closed" && body.PullRequest.Merged:
		return onPullRequest(TypePRMerged, body), true
	}
	return mappedEvent{}, false
}

func reviewEvent(body delivery) (mappedEvent, bool) {
	if body.PullRequest == nil || body.Review == nil || body.Action != "submitted" {
		return mappedEvent{}, false
	}
	mapped := onPullRequest(TypeReviewSubmitted, body)
	mapped.setText(body.Review.HTMLURL, body.Review.Body, body.Review.User)
	mapped.payload["state"] = strings.ToLower(body.Review.State)
	return mapped, true
}

func reviewCommentEvent(body delivery) (mappedEvent, bool) {
	if body.PullRequest == nil || body.Comment == nil || body.Action != "created" {
		return mappedEvent{}, false
	}
	mapped := onPullRequest(TypeReviewComment, body)
	mapped.setText(body.Comment.HTMLURL, body.Comment.Body, body.Comment.User)
	mapped.payload["path"] = body.Comment.Path
	mapped.payload["line"] = body.Comment.Line
	if body.Comment.Line == 0 {
		mapped.payload["line"] = body.Comment.OriginalLine
	}
	return mapped, true
}

func commentEvent(body delivery) (mappedEvent, bool) {
	if body.Issue == nil || body.Comment == nil || body.Action != "created" {
		return mappedEvent{}, false
	}
	mapped := onIssue(TypeCommentCreated, *body.Issue)
	mapped.setText(body.Comment.HTMLURL, body.Comment.Body, body.Comment.User)
	isPullRequest := body.Issue.PullRequestLink != nil
	mapped.payload["isPullRequest"] = isPullRequest
	if isPullRequest {
		mapped.pullRequest = body.Issue.Number
	}
	return mapped, true
}

func issueEvent(body delivery) (mappedEvent, bool) {
	switch {
	case body.Issue == nil:
		return mappedEvent{}, false
	case body.Action == "opened":
		return onIssue(TypeIssueOpened, *body.Issue), true
	case body.Action == "labeled" && body.Label != nil:
		mapped := onIssue(TypeIssueLabeled, *body.Issue)
		mapped.payload["label"] = body.Label.Name
		return mapped, true
	}
	return mappedEvent{}, false
}

func failedRunEvent(body delivery) (mappedEvent, bool) {
	run := body.WorkflowRun
	if run == nil || body.Action != "completed" || run.Conclusion != "failure" {
		return mappedEvent{}, false
	}
	mapped := mappedEvent{eventType: TypeCIFailed, subject: run.HTMLURL, payload: map[string]any{
		"url": run.HTMLURL, "title": run.DisplayTitle, "workflow": run.Name, "branch": run.HeadBranch,
		"commit": run.HeadSHA, "author": run.Actor.Login, "number": 0,
	}}
	// GitHub lists no pull request for a run of a fork.
	if len(run.PullRequests) > 0 {
		mapped.pullRequest = run.PullRequests[0].Number
		mapped.payload["number"] = mapped.pullRequest
		mapped.subject = body.Repository.HTMLURL + "/pull/" + strconv.Itoa(mapped.pullRequest)
	}
	if strings.EqualFold(run.HeadRepository.FullName, body.Repository.FullName) {
		mapped.ownBranch = run.HeadBranch
	}
	return mapped, true
}

// onPullRequest starts an event about the pull request of a delivery.
func onPullRequest(eventType string, body delivery) mappedEvent {
	pr := body.PullRequest
	mapped := onIssue(eventType, pr.issue)
	mapped.pullRequest = pr.Number
	mapped.payload["branch"], mapped.payload["baseBranch"] = pr.Head.Ref, pr.Base.Ref
	if pr.Head.Repo != nil && strings.EqualFold(pr.Head.Repo.FullName, body.Repository.FullName) {
		mapped.ownBranch = pr.Head.Ref
	}
	return mapped
}

// onIssue starts an event about an issue, or about what a pull request has in
// common with one.
func onIssue(eventType string, about issue) mappedEvent {
	labels := make([]string, 0, len(about.Labels))
	for _, label := range about.Labels {
		labels = append(labels, label.Name)
	}
	mapped := mappedEvent{eventType: eventType, subject: about.HTMLURL, payload: map[string]any{
		"number": about.Number, "title": about.Title, "labels": labels,
	}}
	mapped.setText(about.HTMLURL, about.Body, about.User)
	return mapped
}

// setText sets what the event is the text of: the pull request, the issue, the
// review or the comment.
func (m mappedEvent) setText(htmlURL, body string, author user) {
	m.payload["url"], m.payload["body"], m.payload["author"] = htmlURL, forwarded.Text([]byte(body)), author.Login
}
