package github

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/apperror"
)

// installFakeGraphQL makes gh print response on stdout and exit with
// exitCode, as `gh api graphql` does, and returns a function reading the
// arguments of the last run, one per line.
func installFakeGraphQL(t *testing.T, response string, exitCode string) func() []string {
	t.Helper()
	dir := t.TempDir()
	responseFile := filepath.Join(dir, "response.json")
	argsFile := filepath.Join(dir, "args")
	if err := os.WriteFile(responseFile, []byte(response), 0o600); err != nil {
		t.Fatalf("write response: %v", err)
	}
	installFakeGH(t, "#!/bin/sh\nprintf '%s\\n' \"$@\" > '"+argsFile+"'\ncat '"+responseFile+"'\nexit "+exitCode+"\n")
	return func() []string {
		data, err := os.ReadFile(argsFile)
		if err != nil {
			t.Fatalf("read gh args: %v", err)
		}
		return strings.Split(strings.TrimSpace(string(data)), "\n")
	}
}

func hasArgs(args []string, flag string, value string) bool {
	for index := 0; index+1 < len(args); index++ {
		if args[index] == flag && args[index+1] == value {
			return true
		}
	}
	return false
}

// pullRequestNode is a PullRequestFields node with checks, a deployment and
// reviews; head is the head repository and number the pull request number.
func pullRequestNode(number string, head string, isCrossRepository string) string {
	return `{"number":` + number + `,"title":"PR ` + number + `","url":"https://github.com/acme/app/pull/` + number +
		`","state":"OPEN","isDraft":false,"reviewDecision":"CHANGES_REQUESTED","mergeable":"CONFLICTING",` +
		`"mergeStateStatus":"DIRTY","mergedAt":null,"headRefName":"main","baseRefName":"release",` +
		`"headRefOid":"sha-` + number + `","isCrossRepository":` + isCrossRepository + `,` +
		`"headRepository":{"nameWithOwner":"` + head + `"},"repository":{"nameWithOwner":"acme/app"},` +
		`"reviewThreads":{"nodes":[{"isResolved":false},{"isResolved":true},{"isResolved":false}]},` +
		`"comments":{"totalCount":4},` +
		`"latestReviews":{"nodes":[{"author":{"login":"rev"},"state":"CHANGES_REQUESTED","submittedAt":"t"},` +
		`{"author":null,"state":"COMMENTED","submittedAt":"t"}]},` +
		`"commits":{"nodes":[{"commit":{"statusCheckRollup":{"contexts":{"nodes":[` +
		`{"__typename":"CheckRun","name":"test","status":"COMPLETED","conclusion":"FAILURE","title":"2 failed",` +
		`"detailsUrl":"https://ci/1","databaseId":31,"checkSuite":{"workflowRun":{"workflow":{"name":"CI"}}}},` +
		`{"__typename":"CheckRun","name":"lint","status":"IN_PROGRESS","conclusion":null,"title":null,` +
		`"detailsUrl":"https://ci/2","databaseId":32,"checkSuite":null},` +
		`{"__typename":"StatusContext","context":"vercel","state":"SUCCESS","description":"Ready",` +
		`"targetUrl":"https://vercel/1"}]}},` +
		`"deployments":{"nodes":[{"databaseId":99,"environment":"preview","description":"deploy","payload":"{}",` +
		`"createdAt":"c","updatedAt":"u","latestStatus":{"state":"SUCCESS","description":"Live",` +
		`"environmentUrl":"https://preview"}}]}}}]}}`
}

func TestClient_PullRequestDetails_BranchTargetSkipsForksAndMapsDetails(t *testing.T) {
	response := `{"data":{"rateLimit":{"cost":1,"remaining":4990,"resetAt":"2026-12-07T10:00:00Z"},` +
		`"repository":{"t0":{"nodes":[` + pullRequestNode("200", "someone/app", "true") + `,` +
		pullRequestNode("100", "Acme/app", "false") + `]}}}}`
	args := installFakeGraphQL(t, response, "0")

	details, err := NewClient().PullRequestDetails(context.Background(), PullRequestQuery{
		Root: t.TempDir(), Targets: []PullRequestTarget{{Branch: "main", HeadRepository: "acme/app"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !hasArgs(args(), "-F", "owner={owner}") || !hasArgs(args(), "-f", "t0=main") {
		t.Fatalf("expected the cwd repository and the branch variable, got %q", args())
	}
	if details.Cost != 1 || details.RateLimit.Remaining != 4990 {
		t.Fatalf("unexpected cost %+v", details)
	}
	pr := details.PullRequests[0]
	if !pr.Found || pr.Number != 100 || pr.NameWithOwner != "acme/app" || pr.HeadSHA != "sha-100" ||
		pr.Mergeable != "CONFLICTING" || pr.MergeStateStatus != "DIRTY" || pr.UnresolvedReviewThreads != 2 ||
		pr.CommentCount != 4 || len(pr.LatestReviews) != 2 || pr.LatestReviews[0].Author != "rev" {
		t.Fatalf("unexpected pull request %+v", pr)
	}
	wantChecks := []PullRequestCheck{
		{Name: "test", Workflow: "CI", State: "FAILURE", Description: "2 failed", URL: "https://ci/1", JobID: 31},
		{Name: "lint", State: "IN_PROGRESS", URL: "https://ci/2"},
		{Name: "vercel", State: "SUCCESS", Description: "Ready", URL: "https://vercel/1"},
	}
	if len(pr.Checks) != len(wantChecks) {
		t.Fatalf("checks = %+v", pr.Checks)
	}
	for index, want := range wantChecks {
		if pr.Checks[index] != want {
			t.Errorf("check %d = %+v, want %+v", index, pr.Checks[index], want)
		}
	}
	want := PullRequestDeployment{ID: 99, Environment: "preview", State: "success", Description: "Live",
		EnvironmentURL: "https://preview", CreatedAt: "c", UpdatedAt: "u", OriginalPayload: "{}"}
	if len(pr.Deployments) != 1 || pr.Deployments[0] != want {
		t.Fatalf("deployments = %+v, want %+v", pr.Deployments, want)
	}
}

func TestClient_PullRequestDetails_NumberTargetsInNamedRepository(t *testing.T) {
	// gh exits 1 when a selection is missing but still prints the response.
	response := `{"data":{"repository":{"t0":` + pullRequestNode("7", "acme/app", "false") + `,"t1":null}},` +
		`"errors":[{"type":"NOT_FOUND","path":["repository","t1"],"message":"Could not resolve"}]}`
	args := installFakeGraphQL(t, response, "1")

	details, err := NewClient().PullRequestDetails(context.Background(), PullRequestQuery{
		Root: t.TempDir(), NameWithOwner: "acme/app", Targets: []PullRequestTarget{{Number: 7}, {Number: 8}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !hasArgs(args(), "-f", "owner=acme") || !hasArgs(args(), "-F", "t0=7") || !hasArgs(args(), "-F", "t1=8") {
		t.Fatalf("expected the named repository and number variables, got %q", args())
	}
	if !details.PullRequests[0].Found || details.PullRequests[0].Number != 7 || details.PullRequests[1].Found {
		t.Fatalf("expected #7 found and #8 missing, got %+v", details.PullRequests)
	}
}

func TestClient_PullRequestDetails_Failures(t *testing.T) {
	for _, test := range []struct {
		name     string
		response string
		want     FailureKind
	}{
		{"repository not found", `{"data":{"repository":null},` +
			`"errors":[{"type":"NOT_FOUND","path":["repository"],"message":"Could not resolve to a Repository"}]}`,
			FailureNotFound},
		{"rate limited", `{"data":null,"errors":[{"type":"RATE_LIMITED","message":"API rate limit exceeded"}]}`,
			FailureRateLimited},
	} {
		t.Run(test.name, func(t *testing.T) {
			installFakeGraphQL(t, test.response, "1")
			_, err := NewClient().PullRequestDetails(context.Background(), PullRequestQuery{
				Root: t.TempDir(), Targets: []PullRequestTarget{{Number: 1}},
			})
			requireFailure(t, err, test.want)
		})
	}
}

func TestClient_PullRequestDetails_RejectsInvalidQueries(t *testing.T) {
	for _, query := range []PullRequestQuery{
		{NameWithOwner: "acme", Targets: []PullRequestTarget{{Number: 1}}},
		{Targets: []PullRequestTarget{{}}},
	} {
		_, err := NewClient().PullRequestDetails(context.Background(), query)
		var appError *apperror.Error
		if !errors.As(err, &appError) || appError.Code != apperror.InvalidParams {
			t.Errorf("query %+v: error = %v, want invalid params", query, err)
		}
	}
	details, err := NewClient().PullRequestDetails(context.Background(), PullRequestQuery{})
	if err != nil || len(details.PullRequests) != 0 {
		t.Fatalf("no targets must read nothing, got %+v, %v", details, err)
	}
}

func TestClient_BranchPullRequestWithDetails_ReadsOneBranch(t *testing.T) {
	response := `{"data":{"repository":{"t0":{"nodes":[` + pullRequestNode("200", "someone/app", "true") + `]}}}}`
	installFakeGraphQL(t, response, "0")

	status, err := NewClient().BranchPullRequestWithDetails(context.Background(), t.TempDir(), "main", "")
	if err != nil {
		t.Fatal(err)
	}
	if status.Found || status.Branch != "main" {
		t.Fatalf("a fork pull request must not match a same-repository lookup, got %+v", status)
	}
}

func TestChecks_ListAJobRunAgainOnceByItsLatestRun(t *testing.T) {
	var commit graphQLCommit
	payload := `{"statusCheckRollup":{"contexts":{"nodes":[
		{"__typename":"CheckRun","name":"check","conclusion":"FAILURE","databaseId":31,
		 "checkSuite":{"workflowRun":{"workflow":{"name":"CI"}}}},
		{"__typename":"CheckRun","name":"lint","conclusion":"SUCCESS","databaseId":32,
		 "checkSuite":{"workflowRun":{"workflow":{"name":"CI"}}}},
		{"__typename":"CheckRun","name":"check","conclusion":"SUCCESS","databaseId":41,
		 "checkSuite":{"workflowRun":{"workflow":{"name":"CI"}}}},
		{"__typename":"StatusContext","context":"ci/external","state":"SUCCESS"}
	]}}}`
	if err := json.Unmarshal([]byte(payload), &commit); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}

	checks := commit.checks()

	if len(checks) != 3 || checks[0].JobID != 41 || checks[0].State != "SUCCESS" || checks[1].Name != "lint" {
		t.Fatalf("checks = %+v, want check (latest run 41), lint, ci/external", checks)
	}
}
