package app

import (
	"context"

	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/rpc/relay/protocol"
)

// newWebhooks builds the webhook service. It gets URLs and secrets from the
// relay over HTTP, apart from the relay client, which is built later.
func newWebhooks(cfg Config, st stores, hub *eventhub.Hub) *webhook.Service {
	secrets := relay.NewHookSecrets(relay.HookSecretsConfig{
		Session: relayTokens(cfg), NodeID: cfg.NodeID, Enabled: cfg.RelayEnabled, URL: cfg.RelayURL,
		StaticToken: cfg.RelayToken,
	})
	return webhook.NewService(webhook.Deps{
		Store: st.Webhooks, Issue: secrets.Issue, Ingest: hub.Ingest, Recent: st.Hub.RecentEvents,
	})
}

// relayTokens is the session as the relay's token source, or nil without one
// (a nil session must not become a non-nil interface).
func relayTokens(cfg Config) relay.TokenSource {
	if cfg.Session == nil {
		return nil
	}
	return cfg.Session
}

// receiveHookEvents hands the webhook events of the relay to their source.
func receiveHookEvents(webhooks *webhook.Service) relay.EventHandler {
	return func(ctx context.Context, event relay.HookEvent) (protocol.EventAckStatus, string, error) {
		if event.Source != protocol.HookSourceWebhook {
			return protocol.EventRejected, "unsupported source " + string(event.Source), nil
		}
		status, reason, err := webhooks.Receive(ctx, webhook.Request{
			ID: event.ID, WebhookID: event.HookID, ReceivedAt: event.ReceivedAt, Headers: event.Headers,
			Body: event.Body,
		})
		if err != nil {
			return "", "", err
		}
		return ackStatuses[status], reason, nil
	}
}

var ackStatuses = map[webhook.Status]protocol.EventAckStatus{
	webhook.Accepted:  protocol.EventAccepted,
	webhook.Duplicate: protocol.EventDuplicate,
	webhook.Rejected:  protocol.EventRejected,
}
