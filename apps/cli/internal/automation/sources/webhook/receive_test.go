package webhook_test

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"yishan/apps/cli/internal/automation/sources/forwarded"
	"yishan/apps/cli/internal/automation/sources/webhook"
)

func TestReceive_StoresASignedRequestOnce(t *testing.T) {
	h := newHarness(t)
	hook := h.create(t, "Alerts")
	for i, want := range []forwarded.Status{forwarded.Accepted, forwarded.Duplicate} {
		status, _, err := h.service.Receive(context.Background(), signed(hook.ID, "d1", `{"a":1}`))
		if err != nil || status != want {
			t.Fatalf("request %d = %s, %v; want %s", i, status, err, want)
		}
	}
	events := h.events(t)
	if len(events) != 1 {
		t.Fatalf("events = %+v, want one", events)
	}
	event := events[0]
	if event.Subject != hook.ID+"/d1" || event.DedupeKey != "webhook:"+hook.ID+":d1" ||
		event.OccurredAt != "2026-12-12T09:00:00.000Z" ||
		string(event.Payload) != `{"hook":"Alerts","type":"","contentType":"application/json","body":"{\"a\":1}"}` {
		t.Fatalf("event = %+v, payload %s", event, event.Payload)
	}
}

func TestReceive_DedupesPerWebhookAndFallsBackToTheRelayID(t *testing.T) {
	h := newHarness(t)
	first, second := h.create(t, "One"), h.create(t, "Two")
	retried := signed(first.ID, "", "x")
	retried.ID = "relay-2"
	for i, request := range []forwarded.Request{
		signed(first.ID, "d1", "x"), signed(second.ID, "d1", "x"), signed(first.ID, "", "x"), retried,
	} {
		status, _, err := h.service.Receive(context.Background(), request)
		if err != nil || status != forwarded.Accepted {
			t.Fatalf("request %d = %s, %v; want accepted", i, status, err)
		}
	}
}

func TestReceive_RejectsWithoutStoring(t *testing.T) {
	h := newHarness(t)
	hook, revoked := h.create(t, "Alerts"), h.create(t, "Old")
	if _, err := h.service.Revoke(context.Background(), webhook.RefParams{WebhookID: revoked.ID}); err != nil {
		t.Fatalf("revoke: %v", err)
	}
	withSignature := func(signature string) forwarded.Request {
		request := signed(hook.ID, "d1", "body")
		request.Headers["x-yishan-signature-256"] = signature
		return request
	}
	changed := signed(hook.ID, "d1", "body")
	changed.Body = []byte("other body")
	for name, request := range map[string]forwarded.Request{
		"unknown webhook":  signed("missing", "d1", "body"),
		"revoked webhook":  signed(revoked.ID, "d1", "body"),
		"changed body":     changed,
		"no signature":     withSignature(""),
		"not a digest":     withSignature("sha256=zz"),
		"short digest":     withSignature("sha256=abcd"),
		"other algorithm":  withSignature("sha1=" + strings.Repeat("a", 40)),
		"another's digest": withSignature("sha256=" + strings.Repeat("a", 64)),
	} {
		status, reason, err := h.service.Receive(context.Background(), request)
		if err != nil || status != forwarded.Rejected || reason == "" {
			t.Errorf("%s = %s (%q), %v; want rejected with a reason", name, status, reason, err)
		}
	}
	if events := h.events(t); len(events) != 0 {
		t.Fatalf("events = %+v, want none", events)
	}
}

func TestReceive_AFailedWriteIsNotAccepted(t *testing.T) {
	h := newHarness(t)
	hook := h.create(t, "Alerts")
	if _, err := h.database.Exec(`DROP TABLE hub_runs; DROP TABLE hub_events`); err != nil {
		t.Fatalf("break the hub: %v", err)
	}
	if status, _, err := h.service.Receive(context.Background(), signed(hook.ID, "d1", "x")); err == nil {
		t.Fatalf("status = %q without an error, want an error", status)
	}
}

func TestReceive_CutsALongBodyBetweenCharacters(t *testing.T) {
	h := newHarness(t)
	hook := h.create(t, "Alerts")
	body := "x" + strings.Repeat("é", 20_000) // 40001 bytes; a character spans the limit
	if _, _, err := h.service.Receive(context.Background(), signed(hook.ID, "d1", body)); err != nil {
		t.Fatalf("receive: %v", err)
	}
	var payload struct{ Body string }
	if err := json.Unmarshal(h.events(t)[0].Payload, &payload); err != nil {
		t.Fatalf("decode payload: %v", err)
	}
	want := "x" + strings.Repeat("é", 16_383) + "\n[cut: the first 32767 of 40001 bytes]"
	if payload.Body != want {
		t.Fatalf("body has %d bytes and ends %q", len(payload.Body), payload.Body[len(payload.Body)-50:])
	}
}
