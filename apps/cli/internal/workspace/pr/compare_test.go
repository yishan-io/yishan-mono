package pr

import (
	"testing"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

func TestPrMeaningfullyChanged_NilBoth(t *testing.T) {
	if prMeaningfullyChanged(nil, nil) {
		t.Fatal("expected no change when both PRs are nil")
	}
}

func TestPrMeaningfullyChanged_NilToValue(t *testing.T) {
	if !prMeaningfullyChanged(nil, &workspace.PullRequest{Number: 1}) {
		t.Fatal("expected change from nil to a PR")
	}
}

func TestPrMeaningfullyChanged_ValueToNil(t *testing.T) {
	if !prMeaningfullyChanged(&workspace.PullRequest{Number: 1}, nil) {
		t.Fatal("expected change from a PR to nil")
	}
}

func TestPrMeaningfullyChanged_IgnoresUpdatedAt(t *testing.T) {
	prev := &workspace.PullRequest{Number: 1, Status: "open", UpdatedAt: "2026-01-01T00:00:00Z"}
	next := &workspace.PullRequest{Number: 1, Status: "open", UpdatedAt: "2026-02-01T00:00:00Z"}
	if prMeaningfullyChanged(prev, next) {
		t.Fatal("expected UpdatedAt-only difference to be ignored")
	}
}

func TestPrMeaningfullyChanged_DetectsFieldChanges(t *testing.T) {
	cases := []struct {
		name   string
		prev   *workspace.PullRequest
		next   *workspace.PullRequest
		change bool
	}{
		{"number", &workspace.PullRequest{Number: 1}, &workspace.PullRequest{Number: 2}, true},
		{"title", &workspace.PullRequest{Title: "a"}, &workspace.PullRequest{Title: "b"}, true},
		{
			"repository",
			&workspace.PullRequest{NameWithOwner: "a/x"},
			&workspace.PullRequest{NameWithOwner: "a/y"},
			true,
		},
		{"head", &workspace.PullRequest{HeadSHA: "1"}, &workspace.PullRequest{HeadSHA: "2"}, true},
		{
			"mergeable",
			&workspace.PullRequest{Mergeable: "UNKNOWN"},
			&workspace.PullRequest{Mergeable: "CONFLICTING"},
			true,
		},
		{
			"merge state",
			&workspace.PullRequest{MergeStateStatus: "CLEAN"},
			&workspace.PullRequest{MergeStateStatus: "BEHIND"},
			true,
		},
		{"threads", &workspace.PullRequest{UnresolvedReviewThreads: 1}, &workspace.PullRequest{}, true},
		{"comments", &workspace.PullRequest{CommentCount: 1}, &workspace.PullRequest{CommentCount: 2}, true},
		{
			"review",
			&workspace.PullRequest{LatestReviews: []github.PullRequestReview{{Author: "a", State: "COMMENTED"}}},
			&workspace.PullRequest{LatestReviews: []github.PullRequestReview{{Author: "a", State: "APPROVED"}}},
			true,
		},
		{
			"status",
			&workspace.PullRequest{Status: "open"},
			&workspace.PullRequest{Status: "merged"},
			true,
		},
		{
			"checks",
			&workspace.PullRequest{Checks: []github.PullRequestCheck{{Name: "ci"}}},
			&workspace.PullRequest{Checks: []github.PullRequestCheck{{Name: "other"}}},
			true,
		},
		{
			"deployments",
			&workspace.PullRequest{Deployments: []github.PullRequestDeployment{{ID: 1}}},
			&workspace.PullRequest{Deployments: []github.PullRequestDeployment{{ID: 2}}},
			true,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := prMeaningfullyChanged(tc.prev, tc.next); got != tc.change {
				t.Fatalf("prMeaningfullyChanged = %v, want %v", got, tc.change)
			}
		})
	}
}

func TestChecksEqual_ComparesFields(t *testing.T) {
	base := []github.PullRequestCheck{{Name: "ci", State: "PASSED", Workflow: "unit"}}
	if !checksEqual(base, []github.PullRequestCheck{{Name: "ci", State: "PASSED", Workflow: "unit"}}) {
		t.Fatal("expected identical checks to be equal")
	}
	if checksEqual(base, []github.PullRequestCheck{{Name: "ci", State: "FAILED", Workflow: "unit"}}) {
		t.Fatal("expected differing state to be detected")
	}
	if checksEqual(base, []github.PullRequestCheck{{Name: "ci", State: "PASSED"}}) {
		t.Fatal("expected different lengths to be detected")
	}
	if !checksEqual(nil, nil) {
		t.Fatal("expected nil vs nil to be equal")
	}
}

func TestDeploymentsEqual_ComparesFields(t *testing.T) {
	base := []github.PullRequestDeployment{{ID: 1, Environment: "prod", State: "ACTIVE"}}
	if !deploymentsEqual(base, []github.PullRequestDeployment{{ID: 1, Environment: "prod", State: "ACTIVE"}}) {
		t.Fatal("expected identical deployments to be equal")
	}
	if deploymentsEqual(base, []github.PullRequestDeployment{{ID: 1, Environment: "staging", State: "ACTIVE"}}) {
		t.Fatal("expected differing environment to be detected")
	}
	if deploymentsEqual(base, nil) {
		t.Fatal("expected different lengths to be detected")
	}
}

func TestNormalizeWorkspacePullRequestStatus(t *testing.T) {
	cases := []struct {
		pr   github.BranchPullRequestStatus
		want string
	}{
		{github.BranchPullRequestStatus{State: "MERGED"}, "merged"},
		{github.BranchPullRequestStatus{State: "OPEN", MergedAt: "2026-01-01T00:00:00Z"}, "merged"},
		{github.BranchPullRequestStatus{State: "OPEN", IsDraft: true}, "draft"},
		{github.BranchPullRequestStatus{State: "OPEN", ReviewDecision: "REVIEW_REQUIRED"}, "review"},
		{github.BranchPullRequestStatus{State: "OPEN"}, "open"},
		{github.BranchPullRequestStatus{State: "CLOSED"}, "closed"},
		{github.BranchPullRequestStatus{State: "weird"}, "weird"},
	}
	for _, tc := range cases {
		if got := normalizeWorkspacePullRequestStatus(tc.pr); got != tc.want {
			t.Fatalf("normalizeWorkspacePullRequestStatus(%+v) = %q, want %q", tc.pr, got, tc.want)
		}
	}
}
