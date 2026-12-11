package webhook

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"yishan/apps/cli/internal/eventhub"
)

// Request headers, in lower case as the relay forwards them.
const (
	signatureHeader   = "x-yishan-signature-256"
	deliveryHeader    = "x-yishan-delivery"
	contentTypeHeader = "content-type"
)

const signaturePrefix = "sha256="

// maxBodyBytes is how much of a request body an event keeps. The body goes
// into prompts and the run history, where the relay's 1 MiB is too much.
const maxBodyBytes = 32 << 10

// Status is what became of a request.
type Status string

// Request statuses.
const (
	Accepted  Status = "accepted"
	Duplicate Status = "duplicate"
	// Rejected: the webhook is unknown or revoked, or the signature is wrong.
	Rejected Status = "rejected"
)

// Request is one signed request to a webhook's URL.
type Request struct {
	// ID is the relay's id of this attempt; it dedupes requests whose sender
	// gave no X-Yishan-Delivery.
	ID         string
	WebhookID  string
	ReceivedAt string
	Headers    map[string]string
	// Body is the raw body, as signed.
	Body []byte
}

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
func (s *Service) Receive(ctx context.Context, request Request) (Status, string, error) {
	webhook, secret, err := s.deps.Store.Get(ctx, request.WebhookID)
	if errors.Is(err, ErrNotFound) {
		return Rejected, "unknown webhook", nil
	}
	if err != nil {
		return "", "", err
	}
	if !validSignature(secret, request.Body, request.Headers[signatureHeader]) {
		return Rejected, "bad signature", nil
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
		return Duplicate, "", nil
	}
	return Accepted, "", nil
}

func eventOf(webhook Webhook, request Request) (eventhub.Event, error) {
	encoded, err := json.Marshal(payload{
		Hook: webhook.Label, Type: eventTypeOf(request.Body), ContentType: request.Headers[contentTypeHeader],
		Body: bodyText(request.Body),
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

// bodyText is body as text, cut at maxBodyBytes between characters.
func bodyText(body []byte) string {
	if len(body) <= maxBodyBytes {
		return strings.ToValidUTF8(string(body), "�")
	}
	end := maxBodyBytes
	for end > maxBodyBytes-utf8.UTFMax && !utf8.RuneStart(body[end]) {
		end--
	}
	return strings.ToValidUTF8(string(body[:end]), "�") +
		fmt.Sprintf("\n[cut: the first %d of %d bytes]", end, len(body))
}

// validSignature checks "sha256=<hex HMAC-SHA256 of body>" in constant time.
func validSignature(secret string, body []byte, signature string) bool {
	digest, found := strings.CutPrefix(strings.ToLower(strings.TrimSpace(signature)), signaturePrefix)
	if !found {
		return false
	}
	given, err := hex.DecodeString(digest)
	if err != nil {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	return hmac.Equal(given, mac.Sum(nil))
}
