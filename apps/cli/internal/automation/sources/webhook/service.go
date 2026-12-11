package webhook

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"
)

// RPC methods. All of them are local: a client of the relay cannot call them.
const (
	MethodList   = "webhook.list"
	MethodCreate = "webhook.create"
	MethodRevoke = "webhook.revoke"
	// MethodRecentTypes lists the event types webhooks received lately.
	MethodRecentTypes = "webhook.recentTypes"
)

const maxLabelLength = 80

// Store persists webhooks and their secrets.
type Store interface {
	Create(ctx context.Context, webhook Webhook, secret string) error
	List(ctx context.Context) ([]Webhook, error)
	// Get returns a webhook with its secret, or ErrNotFound.
	Get(ctx context.Context, webhookID string) (Webhook, string, error)
	Delete(ctx context.Context, webhookID string) error
}

// Deps are the dependencies of the webhook service.
type Deps struct {
	Store Store
	// Issue asks the relay for the URL and the secret of a new webhook id.
	Issue func(ctx context.Context, webhookID string) (url, secret string, err error)
	// Ingest sends an event to the hub.
	Ingest func(ctx context.Context, event eventhub.Event) (eventhub.Ingested, error)
	// Recent returns the newest events of a source and type.
	Recent func(ctx context.Context, source, eventType string, limit int) ([]eventhub.Event, error)
	Now    func() time.Time
}

// Service implements the webhook.* RPC namespace and receives the requests
// sent to the webhooks.
type Service struct {
	deps Deps
}

// NewService builds the webhook service.
func NewService(deps Deps) *Service {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Service{deps: deps}
}

// CreateParams creates a webhook.
type CreateParams struct {
	Label string `json:"label"`
}

// RefParams identifies one webhook.
type RefParams struct {
	WebhookID string `json:"webhookId"`
}

// CreateResult is a new webhook with its signing secret, which is returned
// only here.
type CreateResult struct {
	Webhook Webhook `json:"webhook"`
	Secret  string  `json:"secret"`
}

// Register binds the webhook methods. It works on a nil Service, which only
// lists them.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, MethodList, s.List)
	rpc.Register(router, MethodCreate, s.Create)
	rpc.Register(router, MethodRevoke, s.Revoke)
	rpc.Register(router, MethodRecentTypes, s.RecentTypes)
}

// List returns the webhooks, newest first, without their secrets.
func (s *Service) List(ctx context.Context) ([]Webhook, error) {
	return s.deps.Store.List(ctx)
}

// Create adds a webhook. Nothing is stored when the relay does not answer
// with a URL and a secret.
func (s *Service) Create(ctx context.Context, req CreateParams) (CreateResult, error) {
	label := strings.TrimSpace(req.Label)
	if label == "" || len([]rune(label)) > maxLabelLength {
		return CreateResult{}, apperror.New(apperror.InvalidParams,
			fmt.Sprintf("label must be 1-%d characters", maxLabelLength))
	}
	webhook := Webhook{ID: uuid.NewString(), Label: label, CreatedAt: eventhub.FormatTime(s.deps.Now())}
	url, secret, err := s.deps.Issue(ctx, webhook.ID)
	if err != nil {
		return CreateResult{}, fmt.Errorf("get the webhook's URL from the relay: %w", err)
	}
	webhook.URL = url
	if err := s.deps.Store.Create(ctx, webhook, secret); err != nil {
		return CreateResult{}, err
	}
	return CreateResult{Webhook: webhook, Secret: secret}, nil
}

// Revoke deletes a webhook; later requests to its URL are rejected.
// Automations that use it keep its id and no longer trigger.
func (s *Service) Revoke(ctx context.Context, req RefParams) (rpc.OKResult, error) {
	if err := s.deps.Store.Delete(ctx, req.WebhookID); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}

// Exists reports whether a webhook exists and was not revoked.
func (s *Service) Exists(ctx context.Context, webhookID string) (bool, error) {
	_, _, err := s.deps.Store.Get(ctx, webhookID)
	if errors.Is(err, ErrNotFound) {
		return false, nil
	}
	return err == nil, err
}
