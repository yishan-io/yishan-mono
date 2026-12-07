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
		if _, err := tracker.Feedback(context.Background(), ws.ID, reference); err != nil {
			t.Fatalf("Feedback(%q): %v", reference, err)
		}
	}
	want := []string{ws.Path + " acme/repo#12", ws.Path + " other/app#3"}
	if strings.Join(fake.feedbackReads, "|") != strings.Join(want, "|") {
		t.Fatalf("reads = %v, want %v", fake.feedbackReads, want)
	}
	if _, err := tracker.Feedback(context.Background(), "missing", "12"); err == nil {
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
