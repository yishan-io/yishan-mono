package github

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/eventhub"
	gh "yishan/apps/cli/internal/github"
)

const (
	catchUpEvery = 6 * time.Hour
	// deliveryHistory is how long GitHub keeps deliveries.
	deliveryHistory = 3 * 24 * time.Hour
	// maxRedeliveries bounds what one pass asks for again, per webhook.
	maxRedeliveries = 50
	// redeliveryPause keeps a pass under the relay's limit of 60 requests a
	// minute for one machine.
	redeliveryPause = 1500 * time.Millisecond
	// cursorOverlap is read again by the next pass: a delivery that started
	// before a pass may be listed only after it.
	cursorOverlap = 5 * time.Minute
)

// CatchUp checks the webhooks and asks GitHub for the deliveries this machine
// missed: at start, whenever the relay connects, and every few hours. One
// goroutine does the passes, so they never overlap.
type CatchUp struct {
	service *Service
	// isConnected reports whether the relay can forward deliveries now.
	isConnected func() bool
	pause       time.Duration

	ctx       context.Context
	cancel    context.CancelFunc
	wake      chan struct{}
	done      sync.WaitGroup
	startOnce sync.Once
}

// NewCatchUp builds the catch-up of service without starting it.
func NewCatchUp(service *Service, isConnected func() bool) *CatchUp {
	ctx, cancel := context.WithCancel(context.Background())
	return &CatchUp{
		service: service, isConnected: isConnected, pause: redeliveryPause,
		ctx: ctx, cancel: cancel, wake: make(chan struct{}, 1),
	}
}

// Start begins the passes.
func (c *CatchUp) Start() error {
	c.startOnce.Do(func() {
		c.done.Add(1)
		go c.loop()
	})
	return nil
}

// Wake asks for a pass soon. It never blocks; requests during a pass become
// one more pass.
func (c *CatchUp) Wake() {
	select {
	case c.wake <- struct{}{}:
	default:
	}
}

// Close stops a running pass and waits for it.
func (c *CatchUp) Close() {
	c.cancel()
	c.done.Wait()
}

func (c *CatchUp) loop() {
	defer c.done.Done()
	ticker := time.NewTicker(catchUpEvery)
	defer ticker.Stop()
	for {
		c.pass()
		select {
		case <-c.ctx.Done():
			return
		case <-ticker.C:
		case <-c.wake:
		}
	}
}

// pass goes over every installed webhook; one that fails does not stop the
// others. Without the relay nothing could arrive, so it waits for the next
// connection.
func (c *CatchUp) pass() {
	if !c.isConnected() {
		return
	}
	hooks, err := c.service.deps.Store.List(c.ctx)
	if err != nil {
		log.Warn().Err(err).Msg("github: list the webhooks to catch up")
		return
	}
	for _, hook := range hooks {
		if c.ctx.Err() != nil {
			return
		}
		if hook.GitHubID == 0 {
			continue
		}
		if err := c.catchUp(hook); err != nil && c.ctx.Err() == nil {
			log.Warn().Err(err).Str("repo", hook.Repo).Msg("github: catch up a webhook")
		}
	}
}

// catchUp checks one webhook first: a delivery that then arrives makes a
// failing one active again.
func (c *CatchUp) catchUp(hook Hook) error {
	isThere, err := c.check(hook)
	if err != nil || !isThere {
		return err
	}
	startedAt := c.service.deps.Now()
	missed, err := c.missed(hook, startedAt)
	if err != nil {
		return err
	}
	cursor := startedAt.Add(-cursorOverlap)
	var failed error
	for i, delivery := range missed {
		if i == maxRedeliveries {
			cursor = delivery.DeliveredAt
			log.Info().
				Str("repo", hook.Repo).
				Int("left", len(missed)-i).
				Msg("github: more missed deliveries than one pass takes")
			break
		}
		if i > 0 && !c.wait() {
			return c.ctx.Err()
		}
		if err := c.redeliver(hook, delivery); err != nil {
			failed = fmt.Errorf("redeliver %s: %w", delivery.GUID, err)
			if isWidespread(err) {
				return failed
			}
		}
	}
	if failed != nil {
		return failed // the cursor stays, so the next pass tries these again
	}
	return c.service.deps.Events.SetCursor(c.ctx, Source, hook.Repo, eventhub.FormatTime(cursor), startedAt)
}

// check records how GitHub sees the webhook, and reports whether it is there.
func (c *CatchUp) check(hook Hook) (bool, error) {
	ctx, cancel := context.WithTimeout(c.ctx, callTimeout)
	defer cancel()
	found, err := c.service.deps.Client.Webhook(ctx, hook.Repo, hook.GitHubID)
	if err != nil && !hasNoAccess(err) {
		return false, fmt.Errorf("check the webhook: %w", err)
	}
	state, message := StateActive, ""
	switch code := found.LastResponse.Code; {
	case err != nil:
		state = StateFailing
		message = "The webhook is gone on GitHub, or you are no longer an admin there. " + err.Error()
	case !found.Active:
		state, message = StateFailing, "The webhook is turned off on GitHub."
	case code >= http.StatusMultipleChoices:
		state = StateFailing
		message = fmt.Sprintf("The last delivery failed: HTTP %d %s", code, found.LastResponse.Message)
	}
	if state != hook.State || message != hook.LastError {
		at := c.service.timestamp()
		if err := c.service.deps.Store.SetState(c.ctx, hook.ID, state, message, at); err != nil {
			return false, err
		}
	}
	return err == nil && found.Active, nil
}

// missed returns the newest attempt of each delivery that never arrived,
// oldest first, since the last full pass.
func (c *CatchUp) missed(hook Hook, now time.Time) ([]gh.Delivery, error) {
	since, err := c.since(hook, now)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(c.ctx, changeTimeout)
	defer cancel()
	attempts, err := c.service.deps.Client.WebhookDeliveries(ctx, hook.Repo, hook.GitHubID, since)
	if err != nil {
		return nil, fmt.Errorf("list the deliveries: %w", err)
	}
	failed := failedDeliveries(attempts)
	keys := make([]string, 0, len(failed))
	for _, delivery := range failed {
		keys = append(keys, dedupeKey(delivery.GUID))
	}
	known, err := c.service.deps.Events.KnownKeys(c.ctx, keys)
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(failed, func(delivery gh.Delivery) bool { return known[dedupeKey(delivery.GUID)] }), nil
}

func (c *CatchUp) since(hook Hook, now time.Time) (time.Time, error) {
	oldest := now.Add(-deliveryHistory)
	cursor, err := c.service.deps.Events.Cursor(c.ctx, Source, hook.Repo)
	if err != nil || cursor == "" {
		return oldest, err
	}
	last, err := eventhub.ParseTime(cursor)
	if err != nil || last.Before(oldest) {
		return oldest, nil // an unreadable cursor only costs a longer read
	}
	return last, nil
}

// failedDeliveries returns the newest attempt of each GUID that no attempt
// delivered and that may work now, oldest first.
func failedDeliveries(attempts []gh.Delivery) []gh.Delivery {
	newest := make(map[string]gh.Delivery)
	isDelivered := make(map[string]bool)
	for _, attempt := range attempts {
		if attempt.StatusCode >= 200 && attempt.StatusCode < 300 {
			isDelivered[attempt.GUID] = true
		}
		if kept, ok := newest[attempt.GUID]; !ok || attempt.DeliveredAt.After(kept.DeliveredAt) {
			newest[attempt.GUID] = attempt
		}
	}
	failed := make([]gh.Delivery, 0)
	for guid, attempt := range newest {
		if !isDelivered[guid] && mayWorkLater(attempt.StatusCode) {
			failed = append(failed, attempt)
		}
	}
	slices.SortFunc(failed, func(a, b gh.Delivery) int { return a.DeliveredAt.Compare(b.DeliveredAt) })
	return failed
}

// mayWorkLater reports whether a delivery that got this answer may get
// another one: there was none, or it was about the machine and not the
// delivery. A rejected or too large delivery would fail again every time.
func mayWorkLater(statusCode int) bool {
	return statusCode < 400 || statusCode >= 500 ||
		statusCode == http.StatusRequestTimeout || statusCode == http.StatusTooManyRequests
}

// isWidespread reports a failure the next call would meet as well.
func isWidespread(err error) bool {
	switch gh.ClassifyFailure(err).Kind {
	case gh.FailureRateLimited, gh.FailureNetwork, gh.FailureNotLoggedIn, gh.FailureGHNotInstalled:
		return true
	}
	return false
}

func (c *CatchUp) redeliver(hook Hook, delivery gh.Delivery) error {
	ctx, cancel := context.WithTimeout(c.ctx, callTimeout)
	defer cancel()
	return c.service.deps.Client.RedeliverWebhook(ctx, hook.Repo, hook.GitHubID, delivery.ID)
}

// wait pauses between redeliveries; it reports false once the daemon stops.
func (c *CatchUp) wait() bool {
	timer := time.NewTimer(c.pause)
	defer timer.Stop()
	select {
	case <-c.ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
