package github

import (
	"context"
	"errors"
	"strings"
	"testing"
)

const feedbackResponse = `{"data":{"repository":{"pullRequest":{"number":42,"title":"Fix login",` +
	`"url":"https://github.com/acme/app/pull/42","headRefName":"fix-login","headRefOid":"sha-42",` +
	`"repository":{"nameWithOwner":"acme/app"},` +
	`"reviewThreads":{"nodes":[` +
	`{"isResolved":true,"isOutdated":false,"path":"done.go","line":1,"startLine":null,` +
	`"comments":{"nodes":[{"author":{"login":"rev"},"body":"fixed","url":"u0","diffHunk":"@@","createdAt":"t"}]}},` +
	`{"isResolved":false,"isOutdated":true,"path":"login.go","line":null,"startLine":null,` +
	`"comments":{"nodes":[` +
	`{"author":{"login":"rev"},"body":"Check the error","url":"https://github.com/acme/app/pull/42#r1",` +
	`"diffHunk":"@@ -1,2 +1,3 @@\n a\n+b","createdAt":"t1"},` +
	`{"author":null,"body":"Agreed","url":"u2","diffHunk":"@@","createdAt":"t2"}]}}]},` +
	`"latestReviews":{"nodes":[` +
	`{"author":{"login":"rev"},"state":"CHANGES_REQUESTED","body":"Please handle errors","url":"r1","submittedAt":"t"},` +
	`{"author":{"login":"quiet"},"state":"CHANGES_REQUESTED","body":"","url":"r2","submittedAt":"t"},` +
	`{"author":{"login":"ok"},"state":"APPROVED","body":"LGTM","url":"r3","submittedAt":"t"}]}}}}}`

func TestPullRequestFeedbackKeepsOnlyWhatIsOpen(t *testing.T) {
	args := installFakeGraphQL(t, feedbackResponse, "0")

	feedback, err := NewClient().PullRequestFeedback(context.Background(), t.TempDir(), "acme/app", 42)
	if err != nil {
		t.Fatalf("PullRequestFeedback: %v", err)
	}
	if !hasArgs(args(), "-f", "owner=acme") || !hasArgs(args(), "-F", "number=42") {
		t.Fatalf("gh args = %v", args())
	}
	if feedback.NameWithOwner != "acme/app" || feedback.HeadRefName != "fix-login" || feedback.HeadSHA != "sha-42" {
		t.Fatalf("feedback = %+v", feedback)
	}
	if len(feedback.ReviewThreads) != 1 {
		t.Fatalf("threads = %+v, want only the unresolved one", feedback.ReviewThreads)
	}
	thread := feedback.ReviewThreads[0]
	if thread.Path != "login.go" || !thread.IsOutdated || thread.URL != "https://github.com/acme/app/pull/42#r1" ||
		!strings.HasSuffix(thread.DiffHunk, "+b") || len(thread.Comments) != 2 || thread.Comments[1].Author != "ghost" {
		t.Fatalf("thread = %+v", thread)
	}
	if len(feedback.ChangeRequests) != 1 || feedback.ChangeRequests[0].Body != "Please handle errors" {
		t.Fatalf("change requests = %+v, want the one that says why", feedback.ChangeRequests)
	}
}

func TestPullRequestFeedbackOfAMissingPullRequestIsNotFound(t *testing.T) {
	installFakeGraphQL(t, `{"data":{"repository":{"pullRequest":null}},"errors":[{"type":"NOT_FOUND",`+
		`"path":["repository","pullRequest"],"message":"Could not resolve"}]}`, "1")

	_, err := NewClient().PullRequestFeedback(context.Background(), t.TempDir(), "acme/app", 9)
	var failure *Failure
	if !errors.As(err, &failure) || failure.Kind != FailureNotFound {
		t.Fatalf("err = %v, want a not-found failure", err)
	}
}

func TestLastLinesAndClip(t *testing.T) {
	if got := lastLines("a\nb\nc\n", 2); got != "b\nc" {
		t.Fatalf("lastLines = %q", got)
	}
	long := strings.Repeat("é", maxCommentBodyRune+5)
	if got := []rune(clip(long)); len(got) != maxCommentBodyRune+1 || got[len(got)-1] != '…' {
		t.Fatalf("clip kept %d runes", len(got))
	}
}
