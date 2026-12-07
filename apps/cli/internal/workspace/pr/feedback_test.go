package pr

import (
	"context"
	"strings"
	"testing"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
)

func TestFeedbackReadsThePullRequestAReferenceNames(t *testing.T) {
	registry, ws := openTrackedWorkspace(t)
	fake := &fakeGitHub{}
	tracker := New(TrackerDeps{Instances: registry, Git: git.NewClient(), GitHub: fake})
	t.Cleanup(tracker.Stop)
	stubPushTarget(tracker)

	for _, reference := range []string{"#12", "https://github.com/other/app/pull/3"} {
		if _, err := tracker.Feedback(context.Background(), ws.ID, reference, FeedbackReviews); err != nil {
			t.Fatalf("Feedback(%q): %v", reference, err)
		}
	}
	want := []string{ws.Path + " acme/repo#12", ws.Path + " other/app#3"}
	if strings.Join(fake.feedbackReads, "|") != strings.Join(want, "|") {
		t.Fatalf("reads = %v, want %v", fake.feedbackReads, want)
	}
	if _, err := tracker.Feedback(context.Background(), "missing", "12", FeedbackReviews); err == nil {
		t.Fatal("Feedback on a workspace that is not open succeeded")
	}
}

func TestReviewPromptListsEachItemAndForbidsReplying(t *testing.T) {
	prompt := ReviewPrompt(github.PullRequestFeedback{
		NameWithOwner: "acme/app", Number: 42, Title: "Fix login", URL: "https://github.com/acme/app/pull/42",
		HeadRefName:    "fix-login",
		ChangeRequests: []github.ChangeRequest{{Author: "rev", Body: "Handle errors\nplease"}},
		ReviewThreads: []github.ReviewThread{{
			Path: "login.go", StartLine: 3, Line: 5, DiffHunk: "@@\n+x := \"```\"", URL: "https://t/1",
			Comments: []github.ReviewComment{{Author: "rev", Body: "Why?"}},
		}},
	})
	for _, want := range []string{
		`Review feedback on pull request acme/app#42 "Fix login" (branch fix-login)`,
		"Do not reply on GitHub, resolve threads",
		"## Changes requested by rev\n> Handle errors\n> please",
		"## Thread 1: login.go:3-5\nhttps://t/1\n````diff\n",
		"rev:\n> Why?",
	} {
		if !strings.Contains(prompt, want) {
			t.Fatalf("prompt lacks %q:\n%s", want, prompt)
		}
	}
	empty := ReviewPrompt(github.PullRequestFeedback{NameWithOwner: "acme/app", Number: 1})
	if !strings.Contains(empty, "Nothing is open") || strings.Contains(empty, "Do not reply") {
		t.Fatalf("empty prompt = %q", empty)
	}
}

func TestFeedbackOnChecksReadsTheFailedJobsLogs(t *testing.T) {
	registry, ws := openTrackedWorkspace(t)
	fake := &fakeGitHub{
		feedback: github.PullRequestFeedback{FailedChecks: []github.FailedCheck{
			{Name: "unit", JobID: 1}, {Name: "e2e", JobID: 2}, {Name: "ci/external"},
		}},
		jobLogs: map[int64]string{1: "##[error]boom"},
	}
	tracker := New(TrackerDeps{Instances: registry, Git: git.NewClient(), GitHub: fake})
	t.Cleanup(tracker.Stop)
	stubPushTarget(tracker)

	feedback, err := tracker.Feedback(context.Background(), ws.ID, "12", FeedbackChecks)
	if err != nil {
		t.Fatalf("Feedback: %v", err)
	}
	checks := feedback.FailedChecks
	if checks[0].Log != "##[error]boom" || checks[1].LogError != "log expired" || checks[2].Log != "" ||
		checks[2].LogError != "" {
		t.Fatalf("checks = %+v", checks)
	}
	reviews, _ := tracker.Feedback(context.Background(), ws.ID, "12", FeedbackReviews)
	if reviews.FailedChecks[0].Log != "" {
		t.Fatal("reading reviews read job logs")
	}
}

func TestChecksPromptGivesEachFailureItsLogAndAsksForAFix(t *testing.T) {
	prompt := ChecksPrompt(github.PullRequestFeedback{
		NameWithOwner: "acme/app", Number: 42, HeadSHA: "abc123",
		FailedChecks: []github.FailedCheck{
			{Name: "unit", Workflow: "CI", Conclusion: "FAILURE", URL: "https://ci/1", JobID: 1, Log: "##[error]boom"},
			{Name: "e2e", Conclusion: "TIMED_OUT", JobID: 2, LogError: "log expired"},
			{Name: "ci/external", Conclusion: "ERROR", Description: "broke", URL: "https://ext/1"},
		},
	})
	for _, want := range []string{
		"Failed checks on pull request acme/app#42",
		"The checks ran on commit abc123.",
		"then commit and push",
		"## CI / unit: failure\nhttps://ci/1\nEnd of the log:\n```\n##[error]boom\n```",
		"## e2e: timed_out\nThe log could not be read (log expired)",
		"## ci/external: error\nhttps://ext/1\nbroke\nThis check runs outside GitHub Actions",
	} {
		if !strings.Contains(prompt, want) {
			t.Fatalf("prompt lacks %q:\n%s", want, prompt)
		}
	}
	if !strings.Contains(ChecksPrompt(github.PullRequestFeedback{}), "No check of the head commit failed.") {
		t.Fatal("empty checks prompt")
	}
}
