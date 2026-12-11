package github

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"time"
)

const (
	webhooksPerPage = 100
	// maxWebhookPages and maxDeliveryPages stop a listing that does not end.
	maxWebhookPages  = 10
	maxDeliveryPages = 50
)

// NewWebhook is a webhook to add to a repository.
type NewWebhook struct {
	URL    string
	Secret string
	Events []string
}

// Webhook is a repository's webhook.
type Webhook struct {
	ID     int64 `json:"id"`
	Active bool  `json:"active"`
	Config struct {
		URL string `json:"url"`
	} `json:"config"`
	// LastResponse is the answer to the newest delivery; Code is 0 before the
	// first one.
	LastResponse struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	} `json:"last_response"`
}

// Delivery is one attempt to deliver an event to a webhook. Every attempt for
// one event has the same GUID.
type Delivery struct {
	ID          int64     `json:"id"`
	GUID        string    `json:"guid"`
	DeliveredAt time.Time `json:"delivered_at"`
	// StatusCode is the HTTP status of the answer, 0 without one.
	StatusCode int `json:"status_code"`
}

// CreateWebhook adds a webhook to a repository and returns its id.
func (c *Client) CreateWebhook(ctx context.Context, nameWithOwner string, hook NewWebhook) (int64, error) {
	body := map[string]any{
		"name": "web", "active": true, "events": hook.Events,
		"config": map[string]string{
			"url": hook.URL, "secret": hook.Secret, "content_type": "json", "insecure_ssl": "0",
		},
	}
	var created Webhook
	if _, err := c.restJSON(ctx, http.MethodPost, repoPath(nameWithOwner)+"/hooks", body, &created); err != nil {
		return 0, err
	}
	if created.ID == 0 {
		return 0, &Failure{Kind: FailureOther, Message: "GitHub created a webhook without an id"}
	}
	return created.ID, nil
}

// FindWebhook returns the id of the repository's webhook for hookURL, or 0.
func (c *Client) FindWebhook(ctx context.Context, nameWithOwner, hookURL string) (int64, error) {
	for page := 1; page <= maxWebhookPages; page++ {
		var hooks []Webhook
		path := fmt.Sprintf("%s/hooks?per_page=%d&page=%d", repoPath(nameWithOwner), webhooksPerPage, page)
		if _, err := c.restJSON(ctx, http.MethodGet, path, nil, &hooks); err != nil {
			return 0, err
		}
		for _, hook := range hooks {
			if hook.Config.URL == hookURL {
				return hook.ID, nil
			}
		}
		if len(hooks) < webhooksPerPage {
			break
		}
	}
	return 0, nil
}

// Webhook reads one webhook of a repository.
func (c *Client) Webhook(ctx context.Context, nameWithOwner string, id int64) (Webhook, error) {
	var hook Webhook
	_, err := c.restJSON(ctx, http.MethodGet, webhookPath(nameWithOwner, id), nil, &hook)
	return hook, err
}

// DeleteWebhook removes a webhook from a repository.
func (c *Client) DeleteWebhook(ctx context.Context, nameWithOwner string, id int64) error {
	_, err := c.rest(ctx, http.MethodDelete, webhookPath(nameWithOwner, id), nil)
	return err
}

// WebhookDeliveries returns the delivery attempts of a webhook since a time,
// newest first. GitHub keeps them for 3 days; of a very long list only the
// newest are read.
func (c *Client) WebhookDeliveries(
	ctx context.Context, nameWithOwner string, id int64, since time.Time,
) ([]Delivery, error) {
	first := fmt.Sprintf("%s/deliveries?per_page=%d", webhookPath(nameWithOwner, id), webhooksPerPage)
	path := first
	var deliveries []Delivery
	for range maxDeliveryPages {
		var page []Delivery
		response, err := c.restJSON(ctx, http.MethodGet, path, nil, &page)
		if err != nil {
			return nil, err
		}
		for _, delivery := range page {
			if delivery.DeliveredAt.Before(since) {
				return deliveries, nil
			}
			deliveries = append(deliveries, delivery)
		}
		cursor := nextCursor(response.Header.Get("Link"))
		if cursor == "" {
			return deliveries, nil
		}
		path = first + "&cursor=" + url.QueryEscape(cursor)
	}
	return deliveries, nil
}

// RedeliverWebhook asks GitHub to send a delivery again.
func (c *Client) RedeliverWebhook(ctx context.Context, nameWithOwner string, id, deliveryID int64) error {
	path := webhookPath(nameWithOwner, id) + "/deliveries/" + strconv.FormatInt(deliveryID, 10) + "/attempts"
	_, err := c.rest(ctx, http.MethodPost, path, nil)
	return err
}

func webhookPath(nameWithOwner string, id int64) string {
	return repoPath(nameWithOwner) + "/hooks/" + strconv.FormatInt(id, 10)
}

var nextLinkPattern = regexp.MustCompile(`<([^>]*)>;\s*rel="next"`)

// nextCursor is the cursor of the next page a Link header names, or "".
func nextCursor(link string) string {
	match := nextLinkPattern.FindStringSubmatch(link)
	if match == nil {
		return ""
	}
	next, err := url.Parse(match[1])
	if err != nil {
		return ""
	}
	return next.Query().Get("cursor")
}
