package github_test

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"testing"
	"time"

	"yishan/apps/cli/internal/automation/sources/forwarded"
	"yishan/apps/cli/internal/automation/sources/github"
	"yishan/apps/cli/internal/automation/sources/github/store"
	"yishan/apps/cli/internal/eventhub"
	eventhubstore "yishan/apps/cli/internal/eventhub/store"
	gh "yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/platform/sqlite"
)

const (
	testSecret = "secret-for-tests"
	testRepo   = "acme/app"
)

var testNow = time.Date(2026, 12, 12, 9, 0, 0, 0, time.UTC)

// fakeGitHub keeps the webhooks of one repository.
type fakeGitHub struct {
	hooks      map[int64]gh.NewWebhook
	created    int
	deliveries []gh.Delivery
	since      time.Time
	// redelivered are the ids asked for again, in order.
	redelivered []int64
	response    int
	isOff       bool
	// createErr is returned by CreateWebhook; with createsAnyway the webhook
	// exists all the same.
	createErr     error
	createsAnyway bool
	// err fails every other call about webhooks.
	err error
	// redeliverErr fails one delivery id.
	redeliverErr map[int64]error
}

func (f *fakeGitHub) Login(context.Context) (string, error) { return "Octo", nil }

func (f *fakeGitHub) CreateWebhook(_ context.Context, _ string, hook gh.NewWebhook) (int64, error) {
	if f.createErr != nil && !f.createsAnyway {
		return 0, f.createErr
	}
	f.created++
	id := int64(f.created)
	f.hooks[id] = hook
	if f.createErr != nil {
		return 0, f.createErr
	}
	return id, nil
}

func (f *fakeGitHub) FindWebhook(_ context.Context, _, hookURL string) (int64, error) {
	for id, hook := range f.hooks {
		if hook.URL == hookURL {
			return id, f.err
		}
	}
	return 0, f.err
}

func (f *fakeGitHub) Webhook(_ context.Context, _ string, id int64) (gh.Webhook, error) {
	if f.err != nil {
		return gh.Webhook{}, f.err
	}
	if _, ok := f.hooks[id]; !ok {
		return gh.Webhook{}, notFound()
	}
	hook := gh.Webhook{ID: id, Active: !f.isOff}
	hook.LastResponse.Code = f.response
	return hook, nil
}

func (f *fakeGitHub) DeleteWebhook(_ context.Context, _ string, id int64) error {
	if f.err != nil {
		return f.err
	}
	if _, ok := f.hooks[id]; !ok {
		return notFound()
	}
	delete(f.hooks, id)
	return nil
}

func (f *fakeGitHub) WebhookDeliveries(
	_ context.Context,
	repo string,
	_ int64,
	since time.Time,
) ([]gh.Delivery, error) {
	f.since = since
	if repo != testRepo {
		return nil, errors.New("no deliveries of " + repo)
	}
	return f.deliveries, nil
}

func (f *fakeGitHub) RedeliverWebhook(_ context.Context, _ string, _, deliveryID int64) error {
	if err := f.redeliverErr[deliveryID]; err != nil {
		return err
	}
	f.redelivered = append(f.redelivered, deliveryID)
	return nil
}

func notFound() error  { return &gh.Failure{Kind: gh.FailureNotFound, Message: "Not Found"} }
func noNetwork() error { return &gh.Failure{Kind: gh.FailureNetwork, Message: "no network"} }

// harness is the GitHub source on a real database and event hub, with a fake
// GitHub and a fake relay.
type harness struct {
	service  *github.Service
	database *sql.DB
	store    *store.Hooks
	events   *eventhubstore.Hub
	github   *fakeGitHub
	projects []github.Project
	issueErr error
	// origins are the rules whose work is on the branch "auto/fix".
	origins []string
}

func newHarness(t *testing.T) *harness {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	h := &harness{
		database: database, store: store.NewHooks(database), events: eventhubstore.NewHub(database),
		github:   &fakeGitHub{hooks: map[int64]gh.NewWebhook{}},
		projects: []github.Project{{ID: "project-1", Repo: testRepo}, {ID: "project-2", Repo: "acme/other"}},
	}
	hub := eventhub.New(eventhub.Deps{
		Store: h.events, NodeID: "node-1", Filters: map[string]eventhub.FilterFunc{github.Source: github.Matches},
	})
	t.Cleanup(hub.Close)
	h.service = github.NewService(github.Deps{
		Store:  h.store,
		Client: h.github,
		Events: h.events,
		Ingest: hub.Ingest,
		Now:    func() time.Time { return testNow },
		Issue: func(_ context.Context, hookID string) (string, string, error) {
			return "https://relay.test/h/u/n/" + hookID, testSecret, h.issueErr
		},
		Projects: func(context.Context) ([]github.Project, error) { return h.projects, nil },
		OriginRules: func(_ context.Context, origin github.Origin) ([]string, error) {
			if origin.Branch == "auto/fix" {
				return h.origins, nil
			}
			return nil, nil
		},
	})
	return h
}

func (h *harness) install(t *testing.T) github.Repo {
	t.Helper()
	repo, err := h.service.Install(context.Background(), github.RepoParams{Repo: testRepo})
	if err != nil {
		t.Fatalf("install: %v", err)
	}
	return repo
}

func (h *harness) hook(t *testing.T) github.Hook {
	t.Helper()
	hook, err := h.store.ByRepo(context.Background(), testRepo)
	if err != nil {
		t.Fatalf("read the webhook: %v", err)
	}
	return hook
}

// rule adds an active rule for an event type to a project.
func (h *harness) rule(t *testing.T, id, projectID, eventType, filters string) {
	t.Helper()
	if err := h.events.CreateRule(context.Background(), eventhub.Rule{
		ID: id, ProjectID: projectID, NodeID: "node-1", Name: id, Status: eventhub.StatusActive,
		TriggerSource: github.Source, TriggerType: eventType, Filters: []byte(filters), ActionKind: "none",
	}, ""); err != nil {
		t.Fatalf("create rule: %v", err)
	}
}

// runs returns "rule:skip reason" of every run, by rule.
func (h *harness) runs(t *testing.T) []string {
	t.Helper()
	rows, err := h.database.Query(
		`SELECT rule_id || ':' || COALESCE(skip_reason, '') FROM hub_runs ORDER BY rule_id, id`,
	)
	if err != nil {
		t.Fatalf("read runs: %v", err)
	}
	defer rows.Close()
	found := []string{}
	for rows.Next() {
		var run string
		if err := rows.Scan(&run); err != nil {
			t.Fatalf("scan run: %v", err)
		}
		found = append(found, run)
	}
	return found
}

func (h *harness) eventsOf(t *testing.T, eventType string) []eventhub.Event {
	t.Helper()
	events, err := h.events.RecentEvents(context.Background(), github.Source, eventType, 100)
	if err != nil {
		t.Fatalf("read events: %v", err)
	}
	return events
}

// signed is a correctly signed delivery to a webhook.
func signed(hookID, name, guid, body string) forwarded.Request {
	mac := hmac.New(sha256.New, []byte(testSecret))
	mac.Write([]byte(body))
	return forwarded.Request{
		ID: "relay-1", HookID: hookID, ReceivedAt: "2026-12-12T08:59:00.000Z", Body: []byte(body),
		Headers: map[string]string{
			"x-hub-signature-256": "sha256=" + hex.EncodeToString(mac.Sum(nil)),
			"x-github-event":      name, "x-github-delivery": guid,
		},
	}
}

// receive sends a delivery that must not fail.
func (h *harness) receive(t *testing.T, name, guid, body string) forwarded.Status {
	t.Helper()
	status, _, err := h.service.Receive(context.Background(), signed(h.hook(t).ID, name, guid, body))
	if err != nil {
		t.Fatalf("receive %s: %v", guid, err)
	}
	return status
}

// delivery wraps fields with the repository and the sender of a delivery.
func delivery(sender, action, fields string) string {
	return fmt.Sprintf(`{"action":%q,"repository":{"full_name":"Acme/App","html_url":"https://github.com/Acme/App"},`+
		`"sender":{"login":%q},%s}`, action, sender, fields)
}

func pullRequest(branch, extra string) string {
	return fmt.Sprintf(`"pull_request":{"number":7,"html_url":"https://github.com/Acme/App/pull/7","title":"Fix",`+
		`"body":"text","user":{"login":"ann"},"labels":[{"name":"bug"}],`+
		`"head":{"ref":%q,"repo":{"full_name":"Acme/App"}},`+
		`"base":{"ref":"main"}%s}`, branch, extra)
}
