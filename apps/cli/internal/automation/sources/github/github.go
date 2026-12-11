// Package github is the GitHub source of Automations. It installs one webhook
// per repository the user ticks, with the user's own gh, and turns the
// deliveries the relay forwards into github.* events. Deliveries that failed
// while this machine was offline are asked for again.
package github

import (
	"context"
	"errors"
	"time"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/eventhub"
	gh "yishan/apps/cli/internal/github"
)

// Source names the events of this source.
const Source = "github"

// Event types.
const (
	TypePROpened        = "github.pr.opened"
	TypePRMerged        = "github.pr.merged"
	TypeReviewSubmitted = "github.pr.review_submitted"
	TypeReviewComment   = "github.pr.review_comment"
	TypeCommentCreated  = "github.comment.created"
	TypeIssueOpened     = "github.issue.opened"
	TypeIssueLabeled    = "github.issue.labeled"
	TypeCIFailed        = "github.ci.failed"
)

// State is how a repository's webhook is doing.
type State string

// Webhook states. StateOff is a repository without a webhook; it is not
// stored.
const (
	StateOff        State = "off"
	StateInstalling State = "installing"
	StateActive     State = "active"
	// StateFailing: GitHub could not deliver to it, or it is gone there.
	StateFailing State = "failing"
	// StateNoAdmin: gh's user may not add webhooks to the repository.
	StateNoAdmin State = "no_admin"
)

// ErrHookNotFound reports a webhook that does not exist or was removed.
var ErrHookNotFound = apperror.NewSentinel(apperror.NotFound, "GitHub webhook not found")

// Hook is the webhook of one repository.
type Hook struct {
	// ID is the id in the webhook's URL on the relay.
	ID   string
	Repo string
	// GitHubID is the webhook's id on GitHub; 0 while that is not known.
	GitHubID  int64
	URL       string
	Secret    string
	State     State
	LastError string
	CreatedAt string
}

// Project is a project whose repository is on GitHub.
type Project struct {
	ID string
	// Repo is "owner/name" in lower case.
	Repo string
}

// Store persists the webhooks and the sender allowlist.
type Store interface {
	Create(ctx context.Context, hook Hook) error
	List(ctx context.Context) ([]Hook, error)
	// Get and ByRepo return ErrHookNotFound for a missing webhook.
	Get(ctx context.Context, hookID string) (Hook, error)
	ByRepo(ctx context.Context, repo string) (Hook, error)
	// SetInstalled records the id GitHub gave a webhook and makes it active.
	SetInstalled(ctx context.Context, hookID string, githubID int64, at string) error
	// SetState changes the state of a webhook; a missing one is left alone.
	SetState(ctx context.Context, hookID string, state State, lastError, at string) error
	Delete(ctx context.Context, hookID string) error
	Senders(ctx context.Context) ([]string, error)
	SetSenders(ctx context.Context, logins []string) error
}

// Client does what the source needs on GitHub.
type Client interface {
	Login(ctx context.Context) (string, error)
	CreateWebhook(ctx context.Context, repo string, hook gh.NewWebhook) (int64, error)
	// FindWebhook returns the id of the webhook for a URL, or 0.
	FindWebhook(ctx context.Context, repo, hookURL string) (int64, error)
	Webhook(ctx context.Context, repo string, id int64) (gh.Webhook, error)
	DeleteWebhook(ctx context.Context, repo string, id int64) error
	WebhookDeliveries(ctx context.Context, repo string, id int64, since time.Time) ([]gh.Delivery, error)
	RedeliverWebhook(ctx context.Context, repo string, id, deliveryID int64) error
}

// Events is the part of the event hub's store that catching up needs.
type Events interface {
	// KnownKeys returns which dedupe keys belong to a stored event.
	KnownKeys(ctx context.Context, dedupeKeys []string) (map[string]bool, error)
	Cursor(ctx context.Context, source, key string) (string, error)
	SetCursor(ctx context.Context, source, key, value string, at time.Time) error
}

// Origin says where an event comes from, to find the rule that caused it.
type Origin struct {
	Repo       string
	ProjectIDs []string
	// Branch is the branch in Repo the event is about; "" when unknown.
	Branch string
	// PullRequest is the number of the pull request; 0 without one.
	PullRequest int
}

// Deps are the dependencies of the GitHub source.
type Deps struct {
	Store  Store
	Client Client
	Events Events
	// Issue asks the relay for the URL and the secret of a new webhook id.
	Issue func(ctx context.Context, hookID string) (url, secret string, err error)
	// Ingest sends an event to the hub.
	Ingest func(ctx context.Context, event eventhub.Event) (eventhub.Ingested, error)
	// Projects lists the projects whose repository is on GitHub.
	Projects func(ctx context.Context) ([]Project, error)
	// OriginRules returns the rules whose own runs led to an event.
	OriginRules func(ctx context.Context, origin Origin) ([]string, error)
	Now         func() time.Time
}

// hasNoAccess reports that GitHub hides the webhooks of a repository from gh's
// user, or refuses them: GitHub answers 404 as well as 403 without admin
// rights.
func hasNoAccess(err error) bool {
	var failure *gh.Failure
	return errors.As(err, &failure) &&
		(failure.Kind == gh.FailureForbidden || failure.Kind == gh.FailureNotFound)
}

func dedupeKey(guid string) string {
	return Source + ":" + guid
}
