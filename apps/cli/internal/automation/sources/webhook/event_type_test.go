package webhook_test

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"yishan/apps/cli/internal/automation/sources/webhook"
)

func TestReceive_ReadsTheEventTypeFromTheBody(t *testing.T) {
	for body, want := range map[string]string{
		`{"type":" build.failed ","data":{"type":"inner"}}`: "build.failed",
		`{"data":{"type":"inner"}}`:                         "",
		`{"Type":"other name"}`:                             "",
		`{"type":7}`:                                        "",
		`{"type":null}`:                                     "",
		`[{"type":"in a list"}]`:                            "",
		`type=build.failed`:                                 "",
		`{"type":"` + strings.Repeat("x", 101) + `"}`:       "",
		`{"log":"` + strings.Repeat("x", 40_000) + `","type":"late"}`: "late", // after the part of the body that is kept
	} {
		h := newHarness(t)
		hook := h.create(t, "CI")
		if _, _, err := h.service.Receive(context.Background(), signed(hook.ID, "d1", body)); err != nil {
			t.Fatalf("receive: %v", err)
		}
		var payload struct{ Type string }
		if err := json.Unmarshal(h.events(t)[0].Payload, &payload); err != nil {
			t.Fatalf("decode payload: %v", err)
		}
		if payload.Type != want {
			t.Errorf("type of %.60s = %q, want %q", body, payload.Type, want)
		}
	}
}

func TestRecentTypes_ListsThoseOfTheWebhooksNewestFirst(t *testing.T) {
	h := newHarness(t)
	first, second := h.create(t, "CI"), h.create(t, "Alerts")
	for i, sent := range []struct{ id, body string }{
		{first.ID, `{"type":"build.failed"}`}, {first.ID, `{"type":"deploy.done"}`}, {first.ID, `{}`},
		{first.ID, `{"type":"build.failed"}`}, {second.ID, `{"type":"disk.full"}`},
	} {
		request := signed(sent.id, "d"+string(rune('a'+i)), sent.body)
		request.ReceivedAt = "2026-12-12T09:00:0" + string(rune('0'+i)) + ".000Z"
		if _, _, err := h.service.Receive(context.Background(), request); err != nil {
			t.Fatalf("receive: %v", err)
		}
	}
	got, err := h.service.RecentTypes(context.Background(), webhook.RecentTypesParams{WebhookIDs: []string{first.ID}})
	if want := []string{"build.failed", "deploy.done"}; err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("recent types = %q, %v; want %q", got, err, want)
	}
}
