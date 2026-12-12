package github

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/automation/sources/forwarded"
	"yishan/apps/cli/internal/eventhub"
)

// Request headers, in lower case as the relay forwards them.
const (
	signatureHeader = "x-hub-signature-256"
	eventHeader     = "x-github-event"
	deliveryHeader  = "x-github-delivery"
)

// Receive checks a delivery again with this machine's copy of the secret, so
// the relay cannot make up events, and sends its event to the hub. Deliveries
// without a use here (other events, senders outside the allowlist) are
// accepted, so GitHub does not count them as failed. The reason says why a
// delivery was rejected. After an error the event was not stored, so the
// delivery must not be answered as accepted.
func (s *Service) Receive(ctx context.Context, request forwarded.Request) (forwarded.Status, string, error) {
	hook, err := s.deps.Store.Get(ctx, request.HookID)
	if errors.Is(err, ErrHookNotFound) || (err == nil && hook.Secret == "") {
		return forwarded.Rejected, "unknown webhook", nil
	}
	if err != nil {
		return "", "", err
	}
	if !forwarded.ValidSignature(hook.Secret, request.Body, request.Headers[signatureHeader]) {
		return forwarded.Rejected, "bad signature", nil
	}
	var body delivery
	if err := json.Unmarshal(request.Body, &body); err != nil {
		return forwarded.Rejected, "unreadable body", nil
	}
	if !strings.EqualFold(body.Repository.FullName, hook.Repo) {
		return forwarded.Rejected, "another repository", nil
	}
	guid := request.Headers[deliveryHeader]
	if guid == "" {
		return forwarded.Rejected, "no delivery id", nil
	}
	if hook.State == StateFailing && hook.GitHubID != 0 {
		// GitHub reaches the webhook again.
		if err := s.deps.Store.SetState(ctx, hook.ID, StateActive, "", s.timestamp()); err != nil {
			return "", "", err
		}
	}
	mapped, isMapped := eventOf(request.Headers[eventHeader], body)
	if !isMapped {
		return forwarded.Accepted, "", nil
	}
	return s.ingest(ctx, hook, guid, mapped, request.ReceivedAt)
}

// ingest sends a mapped event to the hub, unless its sender may not start
// automations or no project has the repository any more.
func (s *Service) ingest(
	ctx context.Context, hook Hook, guid string, mapped mappedEvent, receivedAt string,
) (forwarded.Status, string, error) {
	projectIDs, dropReason, err := s.audience(ctx, hook, mapped.sender)
	if err != nil {
		return "", "", err
	}
	if dropReason != "" {
		log.Info().Str("repo", hook.Repo).Str("type", mapped.eventType).Str("sender", mapped.sender).
			Str("delivery", guid).Msg("github: dropped an event: " + dropReason)
		return forwarded.Accepted, "", nil
	}
	event, err := s.hubEvent(ctx, hook, guid, mapped, projectIDs)
	if err != nil {
		return "", "", err
	}
	// An unreadable time leaves OccurredAt to the hub, which uses its own.
	if received, err := eventhub.ParseTime(receivedAt); err == nil {
		event.OccurredAt = eventhub.FormatTime(received)
	}
	ingested, err := s.deps.Ingest(ctx, event)
	if err != nil {
		return "", "", fmt.Errorf("store an event of %s: %w", hook.Repo, err)
	}
	if ingested.Duplicate {
		return forwarded.Duplicate, "", nil
	}
	return forwarded.Accepted, "", nil
}

// audience returns the projects whose rules may take an event of sender, or
// the reason to drop it.
func (s *Service) audience(
	ctx context.Context, hook Hook, sender string,
) (projectIDs []string, dropReason string, err error) {
	senders, err := s.deps.Store.Senders(ctx)
	if err != nil {
		return nil, "", err
	}
	if !containsFold(senders, sender) {
		return nil, "its sender is not on the allowlist", nil
	}
	projectIDs, err = s.projectIDs(ctx, hook.Repo)
	if err == nil && len(projectIDs) == 0 {
		return nil, "no project has its repository", nil
	}
	return projectIDs, "", err
}

func (s *Service) hubEvent(
	ctx context.Context, hook Hook, guid string, mapped mappedEvent, projectIDs []string,
) (eventhub.Event, error) {
	origins, err := s.deps.OriginRules(ctx, Origin{
		Repo: hook.Repo, ProjectIDs: projectIDs, Branch: mapped.ownBranch, PullRequest: mapped.pullRequest,
	})
	if err != nil {
		return eventhub.Event{}, fmt.Errorf("find the rules that caused an event of %s: %w", hook.Repo, err)
	}
	payload, err := json.Marshal(mapped.payload)
	if err != nil {
		return eventhub.Event{}, fmt.Errorf("encode the payload of %s: %w", mapped.eventType, err)
	}
	return eventhub.Event{
		Source: Source, Type: mapped.eventType, Subject: mapped.subject, DedupeKey: dedupeKey(guid),
		Payload: payload, ProjectIDs: projectIDs, OriginRuleIDs: origins,
	}, nil
}
