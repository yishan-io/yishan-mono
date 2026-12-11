package relayprotocol

import (
	"bytes"
	"encoding/json"
	"fmt"
)

// Webhook events: the relay verifies a signed webhook POST and hands it to
// the daemon of the hook's node as one KindEvent frame; the daemon answers
// with one KindEventAck frame carrying the same id. The relay stores nothing
// and answers the webhook sender only after the ack (or answers 503 when no
// ack arrives in time).

// Event frame kinds. They share the envelope's v and kind fields but carry no
// client id.
const (
	// KindEvent carries one verified webhook delivery (relay to daemon).
	KindEvent EnvelopeKind = "event"
	// KindEventAck answers a KindEvent frame (daemon to relay).
	KindEventAck EnvelopeKind = "eventAck"
)

// HookSource names the signature scheme the relay verified.
type HookSource string

// Hook sources.
const (
	// HookSourceGitHub is a GitHub webhook (X-Hub-Signature-256).
	HookSourceGitHub HookSource = "github"
	// HookSourceWebhook is a generic webhook (X-Yishan-Signature-256).
	HookSourceWebhook HookSource = "webhook"
)

// EventAckStatus is what the daemon did with an event.
type EventAckStatus string

// Event ack statuses.
const (
	// EventAccepted: the daemon took the event (stored it, or dropped it on
	// purpose); the sender gets a 2xx.
	EventAccepted EventAckStatus = "accepted"
	// EventDuplicate: the daemon already had the event; the sender gets a 2xx.
	EventDuplicate EventAckStatus = "duplicate"
	// EventRejected: the daemon refused the event (unknown or revoked hook,
	// signature mismatch); the sender gets a 401.
	EventRejected EventAckStatus = "rejected"
)

// HookEvent is one webhook delivery as the relay received it.
type HookEvent struct {
	// HookID is the hook id from the ingress path; the daemon generated it.
	HookID string     `json:"hookId"`
	Source HookSource `json:"source"`
	// ReceivedAt is when the relay received the request (ISO 8601).
	ReceivedAt string `json:"receivedAt"`
	// Headers are the forwarded request headers, lower-case names, from a
	// fixed allowlist (signature, delivery id, event name, content type).
	Headers map[string]string `json:"headers"`
	// Body is the raw request body, standard base64, so the daemon can
	// verify the signature over the exact bytes.
	Body string `json:"body"`
}

// EventFrame is a KindEvent frame.
type EventFrame struct {
	V    int          `json:"v"`
	Kind EnvelopeKind `json:"kind"`
	// ID is the relay's id for this delivery attempt; the ack repeats it.
	ID    string    `json:"id"`
	Event HookEvent `json:"event"`
}

// EventAck is a KindEventAck frame.
type EventAck struct {
	V      int            `json:"v"`
	Kind   EnvelopeKind   `json:"kind"`
	ID     string         `json:"id"`
	Status EventAckStatus `json:"status"`
	// Reason says why an event was rejected; for logs only.
	Reason string `json:"reason,omitempty"`
}

// FrameKind reads the kind of a v2 text frame from the relay or the daemon
// without validating the rest, so a reader can pick the decoder.
func FrameKind(data []byte) (EnvelopeKind, error) {
	var head struct {
		V    int          `json:"v"`
		Kind EnvelopeKind `json:"kind"`
	}
	if err := json.Unmarshal(data, &head); err != nil {
		return "", fmt.Errorf("%w: %w", ErrInvalidEnvelope, err)
	}
	if head.V != ProtocolVersion {
		return "", fmt.Errorf("%w: version %d", ErrInvalidEnvelope, head.V)
	}
	return head.Kind, nil
}

// EncodeEventFrame validates frame and encodes it with the canonical field
// order (headers sorted by name). It sets V and Kind.
func EncodeEventFrame(frame EventFrame) ([]byte, error) {
	frame.V, frame.Kind = ProtocolVersion, KindEvent
	if err := validateEventFrame(frame); err != nil {
		return nil, err
	}
	return encodeFrame(frame)
}

// DecodeEventFrame parses and validates one KindEvent frame.
func DecodeEventFrame(data []byte) (EventFrame, error) {
	var frame EventFrame
	if err := json.Unmarshal(data, &frame); err != nil {
		return EventFrame{}, fmt.Errorf("%w: %w", ErrInvalidEnvelope, err)
	}
	if err := validateEventFrame(frame); err != nil {
		return EventFrame{}, err
	}
	return frame, nil
}

// EncodeEventAck validates ack and encodes it with the canonical field
// order. It sets V and Kind.
func EncodeEventAck(ack EventAck) ([]byte, error) {
	ack.V, ack.Kind = ProtocolVersion, KindEventAck
	if err := validateEventAck(ack); err != nil {
		return nil, err
	}
	return encodeFrame(ack)
}

// DecodeEventAck parses and validates one KindEventAck frame.
func DecodeEventAck(data []byte) (EventAck, error) {
	var ack EventAck
	if err := json.Unmarshal(data, &ack); err != nil {
		return EventAck{}, fmt.Errorf("%w: %w", ErrInvalidEnvelope, err)
	}
	if err := validateEventAck(ack); err != nil {
		return EventAck{}, err
	}
	return ack, nil
}

func validateEventFrame(frame EventFrame) error {
	if err := validateEventHead(frame.V, frame.Kind, KindEvent, frame.ID); err != nil {
		return err
	}
	event := frame.Event
	if event.HookID == "" || event.ReceivedAt == "" || event.Headers == nil {
		return fmt.Errorf("%w: event needs hookId, receivedAt and headers", ErrInvalidEnvelope)
	}
	if event.Source != HookSourceGitHub && event.Source != HookSourceWebhook {
		return fmt.Errorf("%w: event source %q", ErrInvalidEnvelope, event.Source)
	}
	return nil
}

func validateEventAck(ack EventAck) error {
	if err := validateEventHead(ack.V, ack.Kind, KindEventAck, ack.ID); err != nil {
		return err
	}
	switch ack.Status {
	case EventAccepted, EventDuplicate, EventRejected:
		return nil
	default:
		return fmt.Errorf("%w: event ack status %q", ErrInvalidEnvelope, ack.Status)
	}
}

func validateEventHead(v int, kind EnvelopeKind, want EnvelopeKind, id string) error {
	if v != ProtocolVersion {
		return fmt.Errorf("%w: version %d", ErrInvalidEnvelope, v)
	}
	if kind != want {
		return fmt.Errorf("%w: kind %q, want %q", ErrInvalidEnvelope, kind, want)
	}
	if id == "" || len(id) > MaxClientIDLength {
		return fmt.Errorf("%w: %s id length %d", ErrInvalidEnvelope, kind, len(id))
	}
	return nil
}

// encodeFrame encodes one v2 text frame: no HTML escaping (like JavaScript's
// JSON.stringify), no trailing newline, at most MaxFrameBytes. Go sorts map
// keys, which is the canonical header order.
func encodeFrame(value any) ([]byte, error) {
	var buf bytes.Buffer
	encoder := json.NewEncoder(&buf)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		return nil, fmt.Errorf("encode relay frame: %w", err)
	}
	data := bytes.TrimSuffix(buf.Bytes(), []byte("\n"))
	if len(data) > MaxFrameBytes {
		return nil, fmt.Errorf("%w: %d bytes", ErrFrameTooLarge, len(data))
	}
	return data, nil
}
