// Package webhook is the webhook source of Automations. It keeps the
// webhooks of this machine (a URL on the relay and a signing secret) and
// turns the signed requests the relay forwards into webhook.received events.
package webhook

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/eventhub"
)

// Source and Type name the events of this source.
const (
	Source = "webhook"
	Type   = "webhook.received"
)

// ErrNotFound reports a webhook that does not exist or was revoked.
var ErrNotFound = apperror.NewSentinel(apperror.NotFound, "webhook not found")

// Webhook is one URL other services can send events to. It has no secret:
// Service.Create returns it once, and nothing reads it out again.
type Webhook struct {
	ID        string `json:"id"`
	Label     string `json:"label"`
	URL       string `json:"url"`
	CreatedAt string `json:"createdAt"`
}

// Filters are the filters of a webhook rule: the webhooks that trigger it
// and, when there are any, the event types it is limited to.
type Filters struct {
	HookIDs    []string `json:"hookIds"`
	EventTypes []string `json:"eventTypes,omitempty"`
}

// ParseFilters reads a rule's filters.
func ParseFilters(raw json.RawMessage) (Filters, error) {
	var filters Filters
	if err := json.Unmarshal(raw, &filters); err != nil {
		return Filters{}, fmt.Errorf("read webhook filters: %w", err)
	}
	return filters, nil
}

// subjectOf is the subject of one delivery to a webhook. A generic webhook
// cannot tell whether two requests are about the same thing, so each is its
// own subject: the hub's per-subject policies (skip while running, the loop
// guard) never drop a request because of another one.
func subjectOf(webhookID, delivery string) string {
	return webhookID + "/" + delivery
}

func webhookIDOf(event eventhub.Event) string {
	webhookID, _, _ := strings.Cut(event.Subject, "/")
	return webhookID
}

// Matches reports whether event came from one of the webhooks of rule and,
// when the rule names event types, has one of them; a rule without webhooks
// matches nothing. It is the hub's filter of Source.
func Matches(rule eventhub.Rule, event eventhub.Event) (bool, error) {
	filters, err := ParseFilters(rule.Filters)
	if err != nil {
		return false, err
	}
	if !slices.Contains(filters.HookIDs, webhookIDOf(event)) {
		return false, nil
	}
	if len(filters.EventTypes) == 0 {
		return true, nil
	}
	eventType, err := payloadType(event)
	return err == nil && slices.Contains(filters.EventTypes, eventType), err
}
