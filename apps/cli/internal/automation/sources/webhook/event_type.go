package webhook

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"yishan/apps/cli/internal/eventhub"
)

// MaxEventTypeLength is the longest event type, in characters. A longer
// "type" in a body is not taken for an event type.
const MaxEventTypeLength = 100

// recentEventsRead is how many of the latest events RecentTypes looks at.
const recentEventsRead = 50

// eventTypeOf reads the event type of a request: the text in "type" at the
// top level of a JSON body, or "" without one. It comes from the body because
// the signature covers only that.
func eventTypeOf(body []byte) string {
	var fields map[string]json.RawMessage
	if json.Unmarshal(body, &fields) != nil {
		return ""
	}
	var eventType string
	if json.Unmarshal(fields["type"], &eventType) != nil {
		return ""
	}
	eventType = strings.TrimSpace(eventType)
	if utf8.RuneCountInString(eventType) > MaxEventTypeLength {
		return ""
	}
	return eventType
}

// payloadType is the event type kept in an event's payload.
func payloadType(event eventhub.Event) (string, error) {
	var data payload
	if err := json.Unmarshal(event.Payload, &data); err != nil {
		return "", fmt.Errorf("read webhook payload: %w", err)
	}
	return data.Type, nil
}

// RecentTypesParams names the webhooks whose event types to list.
type RecentTypesParams struct {
	WebhookIDs []string `json:"webhookIds"`
}

// RecentTypes returns the event types the webhooks received lately, newest
// first, as suggestions for a filter.
func (s *Service) RecentTypes(ctx context.Context, req RecentTypesParams) ([]string, error) {
	events, err := s.deps.Recent(ctx, Source, Type, recentEventsRead)
	if err != nil {
		return nil, err
	}
	types := []string{}
	for _, event := range events {
		if !slices.Contains(req.WebhookIDs, webhookIDOf(event)) {
			continue
		}
		eventType, err := payloadType(event)
		if err == nil && eventType != "" && !slices.Contains(types, eventType) {
			types = append(types, eventType)
		}
	}
	return types, nil
}
