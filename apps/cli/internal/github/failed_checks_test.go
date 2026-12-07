package github

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

func TestFailedChecksKeepsFailuresAndTheirJobs(t *testing.T) {
	var commits graphQLNodes[graphQLFeedbackCommit]
	raw := `{"nodes":[{"commit":{"statusCheckRollup":{"contexts":{"nodes":[` +
		`{"__typename":"CheckRun","name":"unit","conclusion":"FAILURE","title":"1 failed","detailsUrl":"https://ci/1",` +
		`"databaseId":77,"checkSuite":{"workflowRun":{"workflow":{"name":"PR Unit Tests"}}}},` +
		`{"__typename":"CheckRun","name":"lint","conclusion":"SUCCESS","databaseId":78,"checkSuite":null},` +
		`{"__typename":"CheckRun","name":"app-check","conclusion":"TIMED_OUT","databaseId":79,"checkSuite":{}},` +
		`{"__typename":"StatusContext","context":"ci/external","state":"ERROR","description":"broke",` +
		`"targetUrl":"https://ext/1"},` +
		`{"__typename":"StatusContext","context":"ci/ok","state":"SUCCESS"}]}}}}]}`
	if err := json.Unmarshal([]byte(raw), &commits); err != nil {
		t.Fatalf("decode: %v", err)
	}

	got := failedChecks(commits)
	want := []FailedCheck{
		{Name: "unit", Workflow: "PR Unit Tests", Conclusion: "FAILURE", Description: "1 failed",
			URL: "https://ci/1", JobID: 77},
		{Name: "app-check", Conclusion: "TIMED_OUT"},
		{Name: "ci/external", Conclusion: "ERROR", Description: "broke", URL: "https://ext/1"},
	}
	if len(got) != len(want) {
		t.Fatalf("failed = %+v", got)
	}
	for index := range want {
		if got[index] != want[index] {
			t.Fatalf("failed[%d] = %+v, want %+v", index, got[index], want[index])
		}
	}
	if checks := failedChecks(graphQLNodes[graphQLFeedbackCommit]{}); checks == nil || len(checks) != 0 {
		t.Fatalf("no commit = %#v, want an empty list", checks)
	}
}

func TestLogTailEndsAtTheLastErrorWithoutTimestampsOrColors(t *testing.T) {
	var log strings.Builder
	for index := range 100 {
		log.WriteString("2026-12-06T06:03:43.2026699Z line " + string(rune('a'+index%26)) + "\n")
	}
	log.WriteString("2026-12-06T06:03:43.2Z \x1b[31mFAIL\x1b[39m architecture.test.ts\r\n")
	log.WriteString("2026-12-06T06:03:43.3Z ##[error]Process completed with exit code 1.\n")
	log.WriteString("2026-12-06T06:03:43.4Z Post job cleanup.\n")

	tail := logTail(log.String())
	lines := strings.Split(tail, "\n")
	if len(lines) != maxJobLogLines || lines[len(lines)-1] != "##[error]Process completed with exit code 1." ||
		lines[len(lines)-2] != "FAIL architecture.test.ts" {
		t.Fatalf("tail ends %q (%d lines)", lines[len(lines)-3:], len(lines))
	}
	if strings.Contains(tail, "Post job cleanup") || strings.Contains(tail, "2026-12-06T") {
		t.Fatalf("tail kept cleanup or timestamps:\n%s", tail)
	}
	long := logTail(strings.Repeat(strings.Repeat("x", 500)+"\n", 60))
	if len(long) > maxJobLogBytes || strings.HasPrefix(long, "\n") {
		t.Fatalf("long tail is %d bytes", len(long))
	}
}

func TestJobLogReadsTheJobsLogThroughGH(t *testing.T) {
	args := installFakeGraphQL(t, "2026-12-06T06:03:43.3Z ##[error]boom", "0")

	log, err := NewClient().JobLog(context.Background(), t.TempDir(), "acme/app", 145975062083)
	if err != nil {
		t.Fatalf("JobLog: %v", err)
	}
	if log != "##[error]boom" {
		t.Fatalf("log = %q", log)
	}
	if got := args(); len(got) != 2 || got[0] != "api" || got[1] != "repos/acme/app/actions/jobs/145975062083/logs" {
		t.Fatalf("gh args = %v", got)
	}
}

func TestFailedChecksOf_PicksTheFailedChecksOfATrackedPullRequest(t *testing.T) {
	failed := FailedChecksOf([]PullRequestCheck{
		{Name: "unit", Workflow: "CI", State: "FAILURE", URL: "https://ci/1", JobID: 7},
		{Name: "lint", State: "IN_PROGRESS"},
		{Name: "deploy", State: "error", Description: "boom"},
		{Name: "docs", State: "SUCCESS"},
	})
	if len(failed) != 2 {
		t.Fatalf("expected two failed checks, got %+v", failed)
	}
	job := failed[0]
	if job.Name != "unit" || job.JobID != 7 || job.Workflow != "CI" || job.URL != "https://ci/1" {
		t.Fatalf("unexpected job check %+v", job)
	}
	if failed[1].Name != "deploy" || failed[1].JobID != 0 || failed[1].Description != "boom" {
		t.Fatalf("unexpected status %+v", failed[1])
	}
}
