package github

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// recordGH is a fake gh script that records its arguments and stdin in dir.
func recordGH(dir string) string {
	return "#!/bin/sh\necho \"$@\" >> '" + dir + "/args'\ncase \"$*\" in *--input*) cat > '" + dir + "/stdin';; esac\n"
}

func readFile(t *testing.T, dir, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestCreateWebhook_SendsTheSecretOnStdinOnly(t *testing.T) {
	dir := t.TempDir()
	installFakeGH(t, recordGH(dir)+fakeGHResponse("201 Created", nil, `{"id":42}`, 0))
	id, err := NewClient().CreateWebhook(context.Background(), "acme/app", NewWebhook{
		URL: "https://relay.test/h", Secret: "hush", Events: []string{"issues"},
	})
	if err != nil || id != 42 {
		t.Fatalf("created %d, %v; want 42", id, err)
	}
	if args := readFile(t, dir, "args"); strings.Contains(args, "hush") ||
		!strings.Contains(args, "-X POST repos/acme/app/hooks") {
		t.Fatalf("args = %s", args)
	}
	want := `{"active":true,"config":{"content_type":"json","insecure_ssl":"0","secret":"hush",` +
		`"url":"https://relay.test/h"},"events":["issues"],"name":"web"}`
	if got := readFile(t, dir, "stdin"); got != want {
		t.Fatalf("stdin = %s, want %s", got, want)
	}
}

func TestCreateWebhook_ClassifiesRefusals(t *testing.T) {
	for _, tc := range []struct {
		status  string
		headers []string
		want    FailureKind
	}{
		{"403 Forbidden", nil, FailureForbidden},
		{"403 Forbidden", []string{"X-Ratelimit-Remaining: 0"}, FailureRateLimited},
		{"404 Not Found", nil, FailureNotFound},
		{"401 Unauthorized", nil, FailureNotLoggedIn},
		{"422 Unprocessable Entity", nil, FailureOther},
	} {
		installFakeGH(t, "#!/bin/sh\n"+fakeGHResponse(tc.status, tc.headers, `{"message":"why"}`, 1))
		_, err := NewClient().CreateWebhook(context.Background(), "acme/app", NewWebhook{Secret: "hush"})
		failure := requireFailure(t, err, tc.want)
		if strings.Contains(failure.Message, "hush") {
			t.Fatalf("the message has the secret: %s", failure.Message)
		}
		if tc.want != FailureRateLimited && !strings.Contains(failure.Message, "why") {
			t.Fatalf("message = %q, want GitHub's reason", failure.Message)
		}
	}
}

func TestWebhookDeliveries_FollowsThePagesUntilSince(t *testing.T) {
	dir := t.TempDir()
	first := fakeGHResponse("200 OK", []string{
		`Link: <https://api.github.com/x?per_page=100&cursor=v1_9>; rel="next"`,
	}, `[{"id":3,"guid":"c","delivered_at":"2026-12-12T09:00:00Z","status_code":202}]`, 0)
	second := fakeGHResponse("200 OK", []string{
		`Link: <https://api.github.com/x?per_page=100&cursor=v1_1>; rel="next"`,
	}, `[{"id":2,"guid":"b","delivered_at":"2026-12-12T08:00:00Z","status_code":503},`+
		`{"id":1,"guid":"a","delivered_at":"2026-12-10T08:00:00Z","status_code":503}]`, 0)
	installFakeGH(t, recordGH(dir)+"case \"$*\" in *cursor=v1_9*)\n"+second+";; esac\n"+first)
	deliveries, err := NewClient().WebhookDeliveries(context.Background(), "acme/app", 42,
		time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC))
	if err != nil || len(deliveries) != 2 || deliveries[0].GUID != "c" || deliveries[1].StatusCode != 503 {
		t.Fatalf("deliveries = %+v, %v; want c and b", deliveries, err)
	}
	if calls := strings.Count(readFile(t, dir, "args"), "\n"); calls != 2 {
		t.Fatalf("gh ran %d times, want 2", calls)
	}
}

func TestFindWebhook_MatchesTheURL(t *testing.T) {
	installFakeGH(t, "#!/bin/sh\n"+fakeGHResponse("200 OK", nil,
		`[{"id":1,"config":{"url":"https://a"}},{"id":2,"config":{"url":"https://b"}}]`, 0))
	for hookURL, want := range map[string]int64{"https://b": 2, "https://c": 0} {
		if id, err := NewClient().FindWebhook(context.Background(), "acme/app", hookURL); err != nil || id != want {
			t.Errorf("%s = %d, %v; want %d", hookURL, id, err, want)
		}
	}
}

func TestDeleteWebhook_AcceptsAnEmptyAnswer(t *testing.T) {
	dir := t.TempDir()
	installFakeGH(t, recordGH(dir)+fakeGHResponse("204 No Content", nil, "", 0))
	if err := NewClient().DeleteWebhook(context.Background(), "acme/app", 42); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if args := readFile(t, dir, "args"); !strings.Contains(args, "-X DELETE repos/acme/app/hooks/42") {
		t.Fatalf("args = %s", args)
	}
}
