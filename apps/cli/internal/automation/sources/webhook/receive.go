package webhook

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/automation/sources/forwarded"
	"yishan/apps/cli/internal/eventhub"
)

// Request headers, in lower case as the relay forwards them.
const (
	signatureHeader   = "x-yishan-signature-256"
	deliveryHeader    = "x-yishan-delivery"
	contentTypeHeader = "content-type"
)

// payload is the event payload: the {{event.x}} variables of a webhook.
type payload struct {
	Hook string `json:"hook"`
	// Type is the request's own event type, "" without one (see eventTypeOf).
	Type        string `json:"type"`
	ContentType string `json:"contentType"`
	Body        string `json:"body"`
}

// Receive checks a request's signature again with this machine's copy of the
// secret, so the relay cannot make up events, and sends its event to the
// hub. The reason says why a request was rejected. After an error the event
// was not stored, so the request must not be answered as accepted.
func (s *Service) Receive(ctx context.Context, request forwarded.Request) (forwarded.Status, string, error) {
	webhook, secret, err := s.deps.Store.Get(ctx, request.HookID)
	if errors.Is(err, ErrNotFound) {
		return forwarded.Rejected, "unknown webhook", nil
	}
	if err != nil {
		return "", "", err
	}
	if !forwarded.ValidSignature(secret, request.Body, request.Headers[signatureHeader]) {
		return forwarded.Rejected, "bad signature", nil
	}
	event, err := eventOf(webhook, request)
	if err != nil {
		return "", "", err
	}
	ingested, err := s.deps.Ingest(ctx, event)
	if err != nil {
		return "", "", fmt.Errorf("store the event of webhook %q: %w", webhook.ID, err)
	}
	if ingested.Duplicate {
		return forwarded.Duplicate, "", nil
	}
	return forwarded.Accepted, "", nil
}

func eventOf(webhook Webhook, request forwarded.Request) (eventhub.Event, error) {
	encoded, err := json.Marshal(payload{
		Hook: webhook.Label, Type: eventTypeOf(request.Body), ContentType: request.Headers[contentTypeHeader],
		Body: forwarded.Text(request.Body),
	})
	if err != nil {
		return eventhub.Event{}, fmt.Errorf("encode webhook payload: %w", err)
	}
	delivery := request.Headers[deliveryHeader]
	if delivery == "" {
		delivery = request.ID
	}
	event := eventhub.Event{
		Source: Source, Type: Type, Subject: subjectOf(webhook.ID, delivery), Payload: encoded,
		DedupeKey: Source + ":" + webhook.ID + ":" + delivery,
	}
	// An unreadable time leaves OccurredAt to the hub, which uses its own.
	if received, err := eventhub.ParseTime(request.ReceivedAt); err == nil {
		event.OccurredAt = eventhub.FormatTime(received)
	}
	return event, nil
}
