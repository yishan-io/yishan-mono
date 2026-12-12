package webhook_test

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"testing"

	"yishan/apps/cli/internal/automation/sources/forwarded"
	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/automation/sources/webhook/store"
	"yishan/apps/cli/internal/eventhub"
	eventhubstore "yishan/apps/cli/internal/eventhub/store"
	"yishan/apps/cli/internal/platform/sqlite"
)

const testSecret = "secret-for-tests"

// harness is the webhook service on a real database and event hub, with a
// fake relay that issues testSecret.
type harness struct {
	service  *webhook.Service
	database *sql.DB
	hub      *eventhubstore.Hub
	issueErr error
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
	h := &harness{database: database, hub: eventhubstore.NewHub(database)}
	hub := eventhub.New(eventhub.Deps{
		Store: h.hub, NodeID: "node-1", Filters: map[string]eventhub.FilterFunc{webhook.Source: webhook.Matches},
	})
	t.Cleanup(hub.Close)
	h.service = webhook.NewService(webhook.Deps{
		Store: store.NewWebhooks(database), Ingest: hub.Ingest, Recent: h.hub.RecentEvents,
		Issue: func(_ context.Context, webhookID string) (string, string, error) {
			return "https://relay.test/h/u/n/" + webhookID, testSecret, h.issueErr
		},
	})
	return h
}

func (h *harness) create(t *testing.T, label string) webhook.Webhook {
	t.Helper()
	created, err := h.service.Create(context.Background(), webhook.CreateParams{Label: label})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	return created.Webhook
}

// signed is a correctly signed request with a delivery id.
func signed(webhookID, delivery, body string) forwarded.Request {
	mac := hmac.New(sha256.New, []byte(testSecret))
	mac.Write([]byte(body))
	return forwarded.Request{
		ID: "relay-1", HookID: webhookID, ReceivedAt: "2026-12-12T09:00:00.000Z", Body: []byte(body),
		Headers: map[string]string{
			"x-yishan-signature-256": "sha256=" + hex.EncodeToString(mac.Sum(nil)),
			"x-yishan-delivery":      delivery, "content-type": "application/json",
		},
	}
}

func (h *harness) events(t *testing.T) []eventhub.Event {
	t.Helper()
	events, err := h.hub.RecentEvents(context.Background(), webhook.Source, webhook.Type, 100)
	if err != nil {
		t.Fatalf("read events: %v", err)
	}
	return events
}
