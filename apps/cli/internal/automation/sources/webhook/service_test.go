package webhook_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/rpc"
)

func TestCreate_ReturnsTheSecretOnce(t *testing.T) {
	h := newHarness(t)
	created, err := h.service.Create(context.Background(), webhook.CreateParams{Label: " Alerts "})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if created.Secret != testSecret || created.Webhook.Label != "Alerts" ||
		created.Webhook.URL != "https://relay.test/h/u/n/"+created.Webhook.ID {
		t.Fatalf("created = %+v", created)
	}
	router := rpc.NewRouter()
	h.service.Register(router)
	listed, err := router.Call(context.Background(), nil, webhook.MethodList, nil)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	encoded, _ := json.Marshal(listed)
	if !strings.Contains(string(encoded), created.Webhook.ID) || strings.Contains(string(encoded), testSecret) {
		t.Fatalf("listed = %s, want the webhook without its secret", encoded)
	}
}

func TestCreate_StoresNothingWithoutASecret(t *testing.T) {
	h := newHarness(t)
	h.issueErr = errors.New("the relay answered 401: unauthorized")
	_, err := h.service.Create(context.Background(), webhook.CreateParams{Label: "Alerts"})
	if !errors.Is(err, h.issueErr) {
		t.Fatalf("err = %v, want the relay's failure", err)
	}
	if webhooks, err := h.service.List(context.Background()); err != nil || len(webhooks) != 0 {
		t.Fatalf("webhooks = %+v, %v; want none", webhooks, err)
	}
}

func TestCreate_RequiresALabel(t *testing.T) {
	h := newHarness(t)
	for _, label := range []string{"  ", strings.Repeat("x", 81)} {
		_, err := h.service.Create(context.Background(), webhook.CreateParams{Label: label})
		if mapped := rpc.MapError(err); err == nil || mapped.Code != rpc.CodeInvalidParams {
			t.Fatalf("label %q: err = %v, want invalid params", label, err)
		}
	}
}

func TestRevoke_RemovesTheWebhook(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	ref := webhook.RefParams{WebhookID: h.create(t, "Alerts").ID}
	if _, err := h.service.Revoke(ctx, ref); err != nil {
		t.Fatalf("revoke: %v", err)
	}
	if found, err := h.service.Exists(ctx, ref.WebhookID); err != nil || found {
		t.Fatalf("exists = %v, %v; want false", found, err)
	}
	if _, err := h.service.Revoke(ctx, ref); rpc.MapError(err).Code != rpc.CodeNotFound {
		t.Fatalf("second revoke: err = %v, want not found", err)
	}
}
