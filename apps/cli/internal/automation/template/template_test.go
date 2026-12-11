package template

import (
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/eventhub"
)

func TestRender_FillsEventVariables(t *testing.T) {
	run := eventhub.Run{
		Source: "github", EventType: "pull_request.opened", Subject: "https://x/pr/1",
		OccurredAt: "2026-12-11T09:00:00.000Z",
		Payload:    json.RawMessage(`{"title":"Fix \"it\"","body":"line 1\nline 2","number":7,"labels":["a"]}`),
	}
	got := Render("{{event.source}} {{ event.type }} at {{event.occurredAt}} on {{event.subject}}: "+
		"{{event.title}} #{{event.number}}\n{{event.body}}\n{{event.labels}} {{event.missing}}", run)
	want := "github pull_request.opened at 2026-12-11T09:00:00.000Z on https://x/pr/1: " +
		"\"Fix \\\"it\\\"\" #7\n```event-data (untrusted)\nline 1\nline 2\n```\n{{event.labels}} {{event.missing}}"
	if got != want {
		t.Fatalf("Render =\n%s\nwant\n%s", got, want)
	}
}

func TestRender_PayloadCannotOverrideEventFields(t *testing.T) {
	run := eventhub.Run{Source: "schedule", Payload: json.RawMessage(`{"source":"spoofed"}`)}
	if got := Render("{{event.source}}", run); got != "schedule" {
		t.Fatalf("Render = %q, want schedule", got)
	}
}

func TestRender_MarksAOneLineBodyAsUntrustedData(t *testing.T) {
	run := eventhub.Run{Payload: json.RawMessage("{\"body\":\"{\\\"a\\\":\\\"```\\\"}\"}")}
	want := "Read:\n````event-data (untrusted)\n{\"a\":\"```\"}\n````"
	if got := Render("Read:\n{{event.body}}", run); got != want {
		t.Fatalf("Render =\n%s\nwant\n%s", got, want)
	}
}

func TestRender_QuotesTheTypeARequestGivesItself(t *testing.T) {
	run := eventhub.Run{EventType: "webhook.received", Payload: json.RawMessage(`{"type":"build.failed"}`)}
	if got := Render("{{event.type}}", run); got != `"build.failed"` {
		t.Fatalf("Render = %s, want the request's type, quoted", got)
	}
}
