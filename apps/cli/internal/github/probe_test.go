package github

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

const probePath = "repos/acme/app/pulls/7"

// fakeGHResponse prints an HTTP response the way `gh api -i` does: a status
// line ending in \n, headers ending in \r\n, then the body. gh exits 1 for
// anything but 2xx and names the status on stderr.
func fakeGHResponse(status string, headers []string, body string, exitCode int) string {
	var script strings.Builder
	script.WriteString("printf 'HTTP/2.0 " + status + "\\n'\n")
	for _, header := range headers {
		script.WriteString("printf '" + header + "\\r\\n'\n")
	}
	script.WriteString("printf '\\r\\n" + body + "'\n")
	if exitCode != 0 {
		script.WriteString("echo 'gh: HTTP " + strings.Fields(status)[0] + "' >&2\n")
	}
	script.WriteString("exit " + strconv.Itoa(exitCode) + "\n")
	return script.String()
}

// countCalls makes the fake gh append one line per run to a file and returns
// a function reading the count.
func countCalls(t *testing.T) (string, func() int) {
	t.Helper()
	countFile := filepath.Join(t.TempDir(), "calls")
	return "echo call >> '" + countFile + "'\n", func() int {
		data, err := os.ReadFile(countFile)
		if err != nil {
			return 0
		}
		return strings.Count(string(data), "call")
	}
}

func requireFailure(t *testing.T, err error, kind FailureKind) *Failure {
	t.Helper()
	var failure *Failure
	if !errors.As(err, &failure) || failure.Kind != kind {
		t.Fatalf("expected %s failure, got %v", kind, err)
	}
	return failure
}

func TestClient_Probe_SendsETagAndTreatsNotModifiedAsUnchanged(t *testing.T) {
	installFakeGH(t, "#!/bin/sh\n"+
		"case \"$*\" in\n"+
		"*'If-None-Match: \"v1\"'*)\n"+
		fakeGHResponse("304 Not Modified", []string{"Etag: \"v1\"", "X-Ratelimit-Remaining: 4999"}, "", 1)+
		";;\n"+
		"esac\n"+
		fakeGHResponse("200 OK", []string{"Etag: \"v1\"", "X-Ratelimit-Remaining: 4998"}, "{\"number\":7}", 0))
	client := NewClient()
	root := t.TempDir()

	first, err := client.Probe(context.Background(), root, probePath)
	if err != nil {
		t.Fatalf("first probe: %v", err)
	}
	if !first.IsChanged || string(first.Body) != `{"number":7}` || first.RateLimit.Remaining != 4998 {
		t.Fatalf("unexpected first probe %+v", first)
	}
	second, err := client.Probe(context.Background(), root, probePath)
	if err != nil {
		t.Fatalf("second probe: %v", err)
	}
	if second.IsChanged || len(second.Body) != 0 || client.ProbeRateLimit().Remaining != 4999 {
		t.Fatalf("expected an unchanged 304 result, got %+v", second)
	}

	otherRoot, err := client.Probe(context.Background(), t.TempDir(), probePath)
	if err != nil || !otherRoot.IsChanged {
		t.Fatalf("another root must not reuse the ETag (placeholders resolve per root), got %+v, %v", otherRoot, err)
	}

	client.ForgetProbe(root, probePath)
	third, err := client.Probe(context.Background(), root, probePath)
	if err != nil || !third.IsChanged {
		t.Fatalf("a forgotten path must be fetched in full, got %+v, %v", third, err)
	}
}

func TestClient_Probe_BacksOffAfterSecondaryRateLimit(t *testing.T) {
	counter, calls := countCalls(t)
	installFakeGH(t, "#!/bin/sh\n"+counter+fakeGHResponse("403 Forbidden", []string{"Retry-After: 30"}, "", 1))
	client := NewClient()
	root := t.TempDir()
	now := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	client.now = func() time.Time { return now }

	_, err := client.Probe(context.Background(), root, probePath)
	failure := requireFailure(t, err, FailureRateLimited)
	if !failure.RetryAt.Equal(now.Add(30 * time.Second)) {
		t.Fatalf("RetryAt = %v, want now+30s", failure.RetryAt)
	}

	_, err = client.Probe(context.Background(), root, "repos/acme/app/pulls/8")
	requireFailure(t, err, FailureRateLimited)
	if calls() != 1 {
		t.Fatalf("a probe during the backoff must not run gh, got %d runs", calls())
	}

	now = now.Add(31 * time.Second)
	_, err = client.Probe(context.Background(), root, probePath)
	requireFailure(t, err, FailureRateLimited)
	if calls() != 2 {
		t.Fatalf("after the backoff the probe must run gh again, got %d runs", calls())
	}
}

func TestClient_Probe_PrimaryRateLimitWaitsForReset(t *testing.T) {
	reset := time.Date(2026, 12, 7, 11, 0, 0, 0, time.UTC)
	headers := []string{"X-Ratelimit-Remaining: 0", "X-Ratelimit-Reset: " + formatUnix(reset)}
	installFakeGH(t, "#!/bin/sh\n"+fakeGHResponse("403 Forbidden", headers, "", 1))
	client := NewClient()
	client.now = func() time.Time { return reset.Add(-10 * time.Minute) }
	root := t.TempDir()

	_, err := client.Probe(context.Background(), root, probePath)
	if failure := requireFailure(t, err, FailureRateLimited); !failure.RetryAt.Equal(reset) {
		t.Fatalf("RetryAt = %v, want the reset time %v", failure.RetryAt, reset)
	}
}

func TestClient_Probe_ClassifiesFailures(t *testing.T) {
	for _, test := range []struct {
		name   string
		script string
		want   FailureKind
	}{
		{"forbidden without rate limit", fakeGHResponse("403 Forbidden", nil, "", 1), FailureOther},
		{"bad credentials", fakeGHResponse("401 Unauthorized", nil, "", 1), FailureNotLoggedIn},
		{"not found", fakeGHResponse("404 Not Found", nil, "", 1), FailureNotFound},
		{"not logged in", "echo 'To get started with GitHub CLI, please run:  gh auth login' >&2\nexit 4\n",
			FailureNotLoggedIn},
		{"network", "echo 'Get \"https://api.github.com/x\": dial tcp: lookup api.github.com: no such host' >&2\n" +
			"exit 1\n", FailureNetwork},
		{"empty output", "exit 0\n", FailureOther},
	} {
		t.Run(test.name, func(t *testing.T) {
			installFakeGH(t, "#!/bin/sh\n"+test.script)
			_, err := NewClient().Probe(context.Background(), t.TempDir(), probePath)
			requireFailure(t, err, test.want)
		})
	}
}

func TestClient_Probe_MissingGH(t *testing.T) {
	client := NewClient()
	client.ghOnce.Do(func() {}) // resolve to no gh binary
	root := t.TempDir()
	_, err := client.Probe(context.Background(), root, probePath)
	requireFailure(t, err, FailureGHNotInstalled)
}

func formatUnix(at time.Time) string {
	return strconv.FormatInt(at.Unix(), 10)
}
