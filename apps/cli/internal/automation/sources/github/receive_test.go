package github_test

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"yishan/apps/cli/internal/automation/sources/forwarded"
	"yishan/apps/cli/internal/automation/sources/github"
)

func TestReceive_StartsTheRulesOfTheRepositorysProjectOnce(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	h.rule(t, "mine", "project-1", github.TypePROpened, `{}`)
	h.rule(t, "other-project", "project-2", github.TypePROpened, `{}`)
	h.rule(t, "other-type", "project-1", github.TypePRMerged, `{}`)
	body := delivery("octo", "opened", pullRequest("fix", ""))
	for i, want := range []forwarded.Status{forwarded.Accepted, forwarded.Duplicate} {
		if got := h.receive(t, "pull_request", "guid-1", body); got != want {
			t.Fatalf("delivery %d = %s, want %s", i, got, want)
		}
	}
	if runs := h.runs(t); !reflect.DeepEqual(runs, []string{"mine:"}) {
		t.Fatalf("runs = %v, want one of the rule of project-1", runs)
	}
	event := h.eventsOf(t, github.TypePROpened)[0]
	if event.Subject != "https://github.com/Acme/App/pull/7" || event.DedupeKey != "github:guid-1" ||
		event.OccurredAt != "2026-12-12T08:59:00.000Z" {
		t.Fatalf("event = %+v", event)
	}
}

func TestReceive_AcceptsButDropsWhatItDoesNotTake(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	opened := func(sender string) string { return delivery(sender, "opened", pullRequest("fix", "")) }
	for name, tc := range map[string]struct{ event, body string }{
		"a sender outside the allowlist": {"pull_request", opened("mallory")},
		"another action":                 {"pull_request", delivery("octo", "edited", pullRequest("fix", ""))},
		"closed without merging":         {"pull_request", delivery("octo", "closed", pullRequest("fix", ""))},
		"a ping":                         {"ping", delivery("octo", "", `"zen":"z"`)},
		"a name the body does not fit":   {"issues", opened("octo")},
	} {
		if got := h.receive(t, tc.event, name, tc.body); got != forwarded.Accepted {
			t.Errorf("%s = %s, want accepted", name, got)
		}
	}
	h.projects = nil
	if got := h.receive(t, "pull_request", "no project", opened("octo")); got != forwarded.Accepted {
		t.Errorf("without a project = %s, want accepted", got)
	}
	var stored int
	if err := h.database.QueryRow(`SELECT COUNT(*) FROM hub_events`).Scan(&stored); err != nil || stored != 0 {
		t.Fatalf("stored %d events, %v; want none", stored, err)
	}
}

func TestReceive_RejectsWhatIsNotGenuine(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	id := h.hook(t).ID
	body := delivery("octo", "opened", pullRequest("fix", ""))
	changed := signed(id, "pull_request", "g", body)
	changed.Body = []byte(strings.Replace(body, "Fix", "Fox", 1))
	unsigned := signed(id, "pull_request", "g", body)
	delete(unsigned.Headers, "x-hub-signature-256")
	for name, request := range map[string]forwarded.Request{
		"unknown webhook":    signed("missing", "pull_request", "g", body),
		"changed body":       changed,
		"no signature":       unsigned,
		"no delivery id":     signed(id, "pull_request", "", body),
		"not JSON":           signed(id, "pull_request", "g", "payload=1"),
		"another repository": signed(id, "pull_request", "g", strings.ReplaceAll(body, "Acme/App", "acme/other")),
	} {
		status, reason, err := h.service.Receive(context.Background(), request)
		if err != nil || status != forwarded.Rejected || reason == "" {
			t.Errorf("%s = %s (%q), %v; want rejected with a reason", name, status, reason, err)
		}
	}
}

func TestReceive_RejectsWithoutASecret(t *testing.T) {
	h := newHarness(t)
	h.github.createErr = notFound()
	h.install(t) // no_admin: the row has no secret
	request := signed(h.hook(t).ID, "pull_request", "g", "{}")
	if status, _, err := h.service.Receive(context.Background(), request); err != nil || status != forwarded.Rejected {
		t.Fatalf("status = %s, %v; want rejected", status, err)
	}
}

func TestReceive_AFailedWriteIsNotAccepted(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	if _, err := h.database.Exec(`DROP TABLE hub_runs; DROP TABLE hub_events`); err != nil {
		t.Fatalf("break the hub: %v", err)
	}
	request := signed(h.hook(t).ID, "pull_request", "g", delivery("octo", "opened", pullRequest("fix", "")))
	if status, _, err := h.service.Receive(context.Background(), request); err == nil {
		t.Fatalf("status = %q without an error", status)
	}
}

func TestReceive_ARuleSkipsItsOwnWorkAndRunsForTheRest(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	h.rule(t, "fixer", "project-1", github.TypeReviewComment, `{}`)
	h.origins = []string{"fixer"}
	comment := func(branch string) string {
		return delivery("octo", "created", pullRequest(branch, "")+`,"comment":{"body":"b","path":"a.go","line":3}`)
	}
	for guid, branch := range map[string]string{"1": "feature", "2": "feature", "3": "auto/fix"} {
		h.receive(t, "pull_request_review_comment", guid, comment(branch))
	}
	runs := strings.Join(h.runs(t), " ")
	if strings.Count(runs, "fixer:own_work") != 1 || strings.Count(runs, "fixer:") != 3 {
		t.Fatalf("runs = %s, want two that run and one skipped as own work", runs)
	}
}

func TestReceive_MapsEachEvent(t *testing.T) {
	const issue = `"issue":{"number":4,"html_url":"https://github.com/Acme/App/issues/4","title":"Broken","body":"b",` +
		`"user":{"login":"ann"},"labels":[{"name":"bug"},{"name":"ui"}]`
	const comment = `"comment":{"html_url":"u","body":"please","user":{"login":"bob"},"path":"a.go",` +
		`"line":null,"original_line":9}`
	const run = `"workflow_run":{"name":"CI","display_title":"Fix","html_url":"run","head_branch":"fix",` +
		`"head_sha":"abc","conclusion":"failure","actor":{"login":"ann"},"head_repository":{"full_name":"Acme/App"},` +
		`"pull_requests":[%s]}`
	for _, tc := range []struct {
		name, action, fields, eventType, subject string
		want                                     map[string]any
	}{
		{"pull_request", "ready_for_review", pullRequest("fix", ""), github.TypePROpened, "/pull/7",
			map[string]any{"number": 7.0, "branch": "fix", "baseBranch": "main", "author": "ann", "body": "text"}},
		{"pull_request", "closed", pullRequest("fix", `,"merged":true`), github.TypePRMerged, "/pull/7",
			map[string]any{"title": "Fix", "repo": "Acme/App", "sender": "octo"}},
		{"pull_request_review", "submitted", pullRequest("fix", "") +
			`,"review":{"html_url":"u","body":"no","state":"CHANGES_REQUESTED","user":{"login":"bob"}}`,
			github.TypeReviewSubmitted, "/pull/7",
			map[string]any{"state": "changes_requested", "author": "bob", "body": "no", "url": "u"}},
		{"pull_request_review_comment", "created", pullRequest("fix", "") + "," + comment,
			github.TypeReviewComment, "/pull/7",
			map[string]any{"path": "a.go", "line": 9.0, "body": "please"}},
		{"issue_comment", "created", issue + `,"pull_request":{"url":"x"}},` + comment,
			github.TypeCommentCreated, "/issues/4",
			map[string]any{"isPullRequest": true, "author": "bob", "number": 4.0}},
		{"issues", "opened", issue + "}", github.TypeIssueOpened, "/issues/4", map[string]any{"title": "Broken"}},
		{"issues", "labeled", issue + `},"label":{"name":"ui"}`, github.TypeIssueLabeled, "/issues/4",
			map[string]any{"label": "ui"}},
		{"workflow_run", "completed", strings.Replace(run, "%s", "", 1), github.TypeCIFailed, "run",
			map[string]any{"workflow": "CI", "branch": "fix", "number": 0.0}},
		{"workflow_run", "completed", strings.Replace(run, "%s", `{"number":7}`, 1), github.TypeCIFailed, "/Acme/App/pull/7",
			map[string]any{"number": 7.0, "commit": "abc"}},
	} {
		h := newHarness(t)
		h.install(t)
		h.receive(t, tc.name, "g", delivery("octo", tc.action, tc.fields))
		events := h.eventsOf(t, tc.eventType)
		if len(events) != 1 || !strings.HasSuffix(events[0].Subject, tc.subject) {
			t.Errorf("%s %s = %+v, want one %s about %s", tc.name, tc.action, events, tc.eventType, tc.subject)
			continue
		}
		var payload map[string]any
		if err := json.Unmarshal(events[0].Payload, &payload); err != nil {
			t.Fatalf("decode payload: %v", err)
		}
		for field, want := range tc.want {
			if payload[field] != want {
				t.Errorf("%s: %s = %v, want %v", tc.eventType, field, payload[field], want)
			}
		}
	}
}

func TestMatches_AppliesEachFilter(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	for id, filters := range map[string]string{
		"1-all":          `{"repos":["acme/app"],"labels":["BUG","x"],"senders":["OCTO"]}`,
		"2-other-label":  `{"labels":["ui"]}`,
		"3-other-sender": `{"senders":["ann"]}`,
		"4-other-repo":   `{"repos":["acme/other"]}`,
		"5-unreadable":   `[]`,
	} {
		h.rule(t, id, "project-1", github.TypePROpened, filters)
	}
	h.receive(t, "pull_request", "g", delivery("octo", "opened", pullRequest("fix", "")))
	if runs := h.runs(t); !reflect.DeepEqual(runs, []string{"1-all:"}) {
		t.Fatalf("runs = %v, want only the first rule", runs)
	}
}

func TestMatches_AnAddedLabelAndAFailedBranch(t *testing.T) {
	h := newHarness(t)
	h.install(t)
	h.rule(t, "bug", "project-1", github.TypeIssueLabeled, `{"labels":["bug"]}`)
	h.rule(t, "main", "project-1", github.TypeCIFailed, `{"branches":["main"]}`)
	for _, added := range []string{"ui", "bug"} { // the issue has "bug" both times
		h.receive(t, "issues", added, delivery("octo", "labeled",
			`"issue":{"number":4,"labels":[{"name":"bug"},{"name":"ui"}]},"label":{"name":"`+added+`"}`))
	}
	for _, branch := range []string{"fix", "main"} {
		h.receive(t, "workflow_run", branch, delivery("octo", "completed",
			`"workflow_run":{"conclusion":"failure","head_branch":"`+branch+`"}`))
	}
	if runs := h.runs(t); !reflect.DeepEqual(runs, []string{"bug:", "main:"}) {
		t.Fatalf("runs = %v, want one of each rule", runs)
	}
}
