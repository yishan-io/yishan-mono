package sandbox

import (
	"context"
	"sync"
	"time"

	"github.com/rs/zerolog/log"
)

const (
	// domainFlushDelay collects the domains of one burst before they are
	// saved; a refused one shows in the chat after it.
	domainFlushDelay = 500 * time.Millisecond
	// maxPendingDomains bounds the domains kept between two flushes.
	maxPendingDomains = 1000
)

// DomainStore keeps the domains chats and runs reached or were refused.
type DomainStore interface {
	// Add merges domains into the ones of the same chat or run.
	Add(ctx context.Context, domains []Domain) error
	List(ctx context.Context, params ListDomainsParams) ([]Domain, error)
	Clear(ctx context.Context, projectID string) error
	Dismiss(ctx context.Context, sessionID, domain string) error
}

type domainKey struct {
	sessionID, domain string
	blocked           bool
}

// domainRecorder saves the domains the proxy sees, grouped as the store does.
type domainRecorder struct {
	store     DomainStore
	onBlocked func(DomainsBlocked)

	mu      sync.Mutex
	pending map[domainKey]Domain
	timer   *time.Timer // runs the next flush; nil while nothing is pending

	flushMu sync.Mutex // one flush at a time, so a list sees every earlier one
}

func newDomainRecorder(store DomainStore, onBlocked func(DomainsBlocked)) *domainRecorder {
	return &domainRecorder{store: store, onBlocked: onBlocked, pending: map[domainKey]Domain{}}
}

func (r *domainRecorder) note(owner Owner, name string, blocked bool) {
	if r.store == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	key := domainKey{owner.SessionID, name, blocked}
	earlier, isKnown := r.pending[key]
	if !isKnown && len(r.pending) >= maxPendingDomains {
		return
	}
	r.pending[key] = Domain{
		OwnerKind: owner.Kind, SessionID: owner.SessionID, WorkspaceID: owner.WorkspaceID, ProjectID: owner.ProjectID,
		Title: owner.Title, Domain: name, Blocked: blocked, Count: earlier.Count + 1, LastAt: time.Now().UTC(),
	}
	if r.timer == nil {
		r.timer = time.AfterFunc(domainFlushDelay, func() { r.flush(context.Background()) })
	}
}

// flush saves the pending domains, then tells about the blocked ones.
func (r *domainRecorder) flush(ctx context.Context) {
	r.flushMu.Lock()
	defer r.flushMu.Unlock()
	r.mu.Lock()
	if r.timer != nil {
		r.timer.Stop()
		r.timer = nil
	}
	domains := make([]Domain, 0, len(r.pending))
	blocked := map[string]bool{}
	for _, domain := range r.pending {
		domains = append(domains, domain)
		if domain.Blocked {
			blocked[domain.SessionID] = true
		}
	}
	clear(r.pending)
	r.mu.Unlock()
	if len(domains) == 0 {
		return
	}
	if err := r.store.Add(ctx, domains); err != nil {
		log.Warn().Err(err).Int("domains", len(domains)).Msg("sandbox: save reached domains")
		return
	}
	if r.onBlocked == nil {
		return
	}
	for sessionID := range blocked {
		r.onBlocked(DomainsBlocked{SessionID: sessionID})
	}
}

// ListDomains returns the domains chats and runs reached or were refused, the
// latest first.
func (s *Service) ListDomains(ctx context.Context, params ListDomainsParams) (ListDomainsResult, error) {
	if s == nil || s.deps.DomainStore == nil {
		return ListDomainsResult{}, errUnavailable
	}
	s.domains.flush(ctx)
	domains, err := s.deps.DomainStore.List(ctx, params)
	return ListDomainsResult{Domains: domains}, err
}

// ClearDomains forgets the domains of a project, or all without one.
func (s *Service) ClearDomains(ctx context.Context, params ClearDomainsParams) error {
	if s == nil || s.deps.DomainStore == nil {
		return errUnavailable
	}
	s.domains.flush(ctx)
	return s.deps.DomainStore.Clear(ctx, params.ProjectID)
}

// DismissDomain notes that the user has seen a refused domain in a chat.
func (s *Service) DismissDomain(ctx context.Context, params DismissDomainParams) error {
	if s == nil || s.deps.DomainStore == nil {
		return errUnavailable
	}
	s.domains.flush(ctx)
	return s.deps.DomainStore.Dismiss(ctx, params.SessionID, params.Domain)
}
