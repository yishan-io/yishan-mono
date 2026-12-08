package pr

import (
	"testing"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

func TestPrMeaningfullyChanged(t *testing.T) {
	cases := []struct {
		name   string
		prev   *workspace.PullRequest
		next   *workspace.PullRequest
		change bool
	}{
		{"nil to nil", nil, nil, false},
		{"nil to value", nil, &workspace.PullRequest{Number: 1}, true},
		{"value to nil", &workspace.PullRequest{Number: 1}, nil, true},
		{
			"updatedAt only is ignored",
			&workspace.PullRequest{Number: 1, Status: "open", UpdatedAt: "2026-01-01T00:00:00Z"},
			&workspace.PullRequest{Number: 1, Status: "open", UpdatedAt: "2026-02-01T00:00:00Z"},
			false,
		},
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

func TestChecksAndDeploymentsEqual(t *testing.T) {
	checks := []github.PullRequestCheck{{Name: "ci", State: "PASSED", Workflow: "unit"}}
	deployments := []github.PullRequestDeployment{{ID: 1, Environment: "prod", State: "ACTIVE"}}
	cases := []struct {
		name string
		got  bool
		want bool
	}{
		{"identical checks", checksEqual(checks, append([]github.PullRequestCheck(nil), checks...)), true},
		{"differing check state", checksEqual(checks,
			[]github.PullRequestCheck{{Name: "ci", State: "FAILED", Workflow: "unit"}}), false},
		{"differing check workflow", checksEqual(checks,
			[]github.PullRequestCheck{{Name: "ci", State: "PASSED"}}), false},
		{"nil checks", checksEqual(nil, nil), true},
		{"identical deployments", deploymentsEqual(deployments,
			append([]github.PullRequestDeployment(nil), deployments...)), true},
		{"differing environment", deploymentsEqual(deployments,
			[]github.PullRequestDeployment{{ID: 1, Environment: "staging", State: "ACTIVE"}}), false},
		{"different deployment lengths", deploymentsEqual(deployments, nil), false},
	}
	for _, tc := range cases {
		if tc.got != tc.want {
			t.Errorf("%s = %v, want %v", tc.name, tc.got, tc.want)
		}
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
