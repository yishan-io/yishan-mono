// Package automation is the Node application service for the automation.*
// RPC namespace. An automation is a rule of the local event hub: a trigger
// (a schedule or a webhook), an action (run an agent, or delegate to one in a
// new workspace) and its runs.
// This package maps the hub's rules, events and runs to the wire shape the
// desktop, CLI and agent tools use.
package automation

import (
	"context"
	"errors"
	"fmt"
	"time"

	"yishan/apps/cli/internal/automation/sources/schedule"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"

	"github.com/google/uuid"
)

// Store persists the hub rules, events and runs behind automations.
type Store interface {
	CreateRule(ctx context.Context, rule eventhub.Rule, cursor string) error
	RuleState(ctx context.Context, ruleID string) (eventhub.RuleState, error)
	ListRuleStates(ctx context.Context, source, projectID string) ([]eventhub.RuleState, error)
	SaveRule(ctx context.Context, rule eventhub.Rule, cursor string) error
	DeleteRule(ctx context.Context, ruleID string) error
	ListRuns(ctx context.Context, ruleID string, limit int) ([]eventhub.Run, error)
	GetEvent(ctx context.Context, eventID string) (eventhub.Event, error)
	RecentEvents(ctx context.Context, source, eventType string, limit int) ([]eventhub.Event, error)
}

// IngestFunc sends an event to the hub, which records and starts its runs.
type IngestFunc func(ctx context.Context, event eventhub.Event) (eventhub.Ingested, error)

// Automation changes a Changed callback reports.
const (
	ChangeCreated = "created"
	ChangeUpdated = "updated"
	ChangeDeleted = "deleted"
	// ChangeRun is a run of the automation that was created, started or
	// finished.
	ChangeRun = "run"
)

// Deps are the explicit dependencies of the automation service.
type Deps struct {
	Store         Store
	ProjectExists func(ctx context.Context, projectID string) (bool, error)
	// NodeID identifies this daemon; automations only run on their own node.
	NodeID string
	// Ingest sends manual and test runs to the event hub; nil when the hub
	// is not running.
	Ingest IngestFunc
	// HookExists reports whether a webhook a trigger names exists. Without it
	// every webhook is refused.
	HookExists func(ctx context.Context, webhookID string) (bool, error)
	// ScheduleChanged tells the schedule source to re-read the active rules.
	ScheduleChanged func()
	// Changed reports a change to an automation, whoever made it, so views
	// of it can refresh. Changes to its runs come from the hub. Optional.
	Changed func(automationID, change string)
	Now     func() time.Time
}

// Service implements the automation.* RPC namespace.
type Service struct {
	deps Deps
}

// NewService builds the automation service.
func NewService(deps Deps) *Service {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Service{deps: deps}
}

func (s *Service) now() time.Time {
	return s.deps.Now().UTC()
}

func (s *Service) scheduleChanged() {
	if s.deps.ScheduleChanged != nil {
		s.deps.ScheduleChanged()
	}
}

func (s *Service) changed(automationID, change string) {
	if s.deps.Changed != nil {
		s.deps.Changed(automationID, change)
	}
}

// List returns the automations, optionally for one project, newest first.
func (s *Service) List(ctx context.Context, req rpc.AutomationListParams) ([]Automation, error) {
	states, err := s.deps.Store.ListRuleStates(ctx, "", req.ProjectID)
	if err != nil {
		return nil, err
	}
	automations := make([]Automation, 0, len(states))
	for _, state := range states {
		automation, err := automationOf(state)
		if err != nil {
			return nil, err
		}
		automations = append(automations, automation)
	}
	return automations, nil
}

// Get returns one automation.
func (s *Service) Get(ctx context.Context, req rpc.AutomationRefParams) (Automation, error) {
	automation, _, err := s.stored(ctx, req.AutomationID)
	return automation, err
}

// TriggerTypes lists the triggers this daemon offers and their prompt
// variables.
func (s *Service) TriggerTypes(context.Context, rpc.AutomationTriggerTypesParams) ([]TriggerType, error) {
	return triggerTypes, nil
}

// Create adds an automation for a project of this node; a schedule's first
// occurrence is computed at once.
func (s *Service) Create(ctx context.Context, req rpc.AutomationCreateParams) (Automation, error) {
	if err := s.requireLocalNode(req.NodeID); err != nil {
		return Automation{}, err
	}
	if err := s.requireProject(ctx, req.ProjectID); err != nil {
		return Automation{}, err
	}
	d, err := definitionOf(req).normalize()
	if err != nil {
		return Automation{}, invalidParams(err.Error())
	}
	if err := s.requireHooks(ctx, d.Trigger.Filters); err != nil {
		return Automation{}, err
	}
	now := eventhub.FormatTime(s.now())
	rule, err := newRule(eventhub.Rule{
		ID: uuid.Must(uuid.NewV7()).String(), ProjectID: req.ProjectID, NodeID: s.deps.NodeID,
		Status: StatusActive, CreatedAt: now, UpdatedAt: now,
	}, d)
	if err != nil {
		return Automation{}, err
	}
	next, err := s.nextFire(d)
	if err != nil {
		return Automation{}, err
	}
	if err := s.deps.Store.CreateRule(ctx, rule, next); err != nil {
		return Automation{}, err
	}
	s.scheduleChanged()
	s.changed(rule.ID, ChangeCreated)
	return s.Get(ctx, rpc.AutomationRefParams{AutomationID: rule.ID})
}

// Update edits an automation. The next occurrence is recomputed when the
// schedule changed or the automation is active.
func (s *Service) Update(ctx context.Context, req rpc.AutomationUpdateParams) (Automation, error) {
	automation, rule, err := s.stored(ctx, req.AutomationID)
	if err != nil {
		return Automation{}, err
	}
	if req.NodeID != nil {
		if err := s.requireLocalNode(*req.NodeID); err != nil {
			return Automation{}, err
		}
	}
	current := definitionFrom(automation)
	if err := current.checkPatch(req); err != nil {
		return Automation{}, invalidParams(err.Error())
	}
	d, err := current.patch(req).normalize()
	if err != nil {
		return Automation{}, invalidParams(err.Error())
	}
	// A revoked webhook stays in the automation until its trigger is edited.
	if req.Trigger != nil {
		if err := s.requireHooks(ctx, d.Trigger.Filters); err != nil {
			return Automation{}, err
		}
	}
	if rule, err = applyDefinition(rule, d); err != nil {
		return Automation{}, err
	}
	next := "" // keeps the cursor
	if scheduleMoved(current.Trigger, d.Trigger) || rule.Status == StatusActive {
		if next, err = s.nextFire(d); err != nil {
			return Automation{}, err
		}
	}
	return s.save(ctx, rule, next)
}

// SetStatus turns an automation on or off. Turned on, a schedule restarts
// from its next future occurrence; turned off, it can still be run by hand.
func (s *Service) SetStatus(ctx context.Context, req rpc.AutomationSetStatusParams) (Automation, error) {
	if req.Status != StatusActive && req.Status != StatusPaused {
		return Automation{}, invalidParams(fmt.Sprintf("status must be %q or %q", StatusActive, StatusPaused))
	}
	automation, rule, err := s.stored(ctx, req.AutomationID)
	if err != nil {
		return Automation{}, err
	}
	rule.Status = req.Status
	next := "" // keeps the cursor
	if req.Status == StatusActive {
		if next, err = s.nextFire(definitionFrom(automation)); err != nil {
			return Automation{}, err
		}
	}
	return s.save(ctx, rule, next)
}

// Delete removes an automation and its runs.
func (s *Service) Delete(ctx context.Context, req rpc.AutomationRefParams) (rpc.OKResult, error) {
	automation, _, err := s.stored(ctx, req.AutomationID)
	if err != nil {
		return rpc.OKResult{}, err
	}
	if err := s.deps.Store.DeleteRule(ctx, automation.ID); err != nil {
		return rpc.OKResult{}, toRPCError(err, automation.ID)
	}
	s.scheduleChanged()
	s.changed(automation.ID, ChangeDeleted)
	return rpc.OKResult{OK: true}, nil
}

// save writes rule and, when next is not empty, its next occurrence.
func (s *Service) save(ctx context.Context, rule eventhub.Rule, next string) (Automation, error) {
	rule.UpdatedAt = eventhub.FormatTime(s.now())
	if err := s.deps.Store.SaveRule(ctx, rule, next); err != nil {
		return Automation{}, toRPCError(err, rule.ID)
	}
	s.scheduleChanged()
	s.changed(rule.ID, ChangeUpdated)
	return s.Get(ctx, rpc.AutomationRefParams{AutomationID: rule.ID})
}

// scheduleMoved reports a schedule whose times changed.
func scheduleMoved(before, after Trigger) bool {
	if before.Schedule == nil || after.Schedule == nil {
		return false
	}
	return before.Schedule.CronExpression != after.Schedule.CronExpression ||
		before.Schedule.Timezone != after.Schedule.Timezone
}

// nextFire is the schedule's next occurrence after now; empty for a trigger
// that waits for outside events.
func (s *Service) nextFire(d definition) (string, error) {
	if d.Trigger.Schedule == nil {
		return "", nil
	}
	next, err := schedule.NextRunAt(d.Trigger.Schedule.CronExpression, d.Trigger.Schedule.Timezone, s.now())
	if err != nil {
		return "", invalidParams(err.Error())
	}
	return eventhub.FormatTime(next), nil
}

func (s *Service) requireLocalNode(nodeID string) error {
	if nodeID != "" && nodeID != s.deps.NodeID {
		return invalidParams("automations run on the machine that owns them; nodeId must be this daemon's node")
	}
	return nil
}

// requireHooks checks that the webhooks a trigger names exist.
func (s *Service) requireHooks(ctx context.Context, filters *rpc.AutomationTriggerFilters) error {
	if filters == nil {
		return nil
	}
	for _, id := range filters.HookIDs {
		found := false
		if s.deps.HookExists != nil {
			var err error
			if found, err = s.deps.HookExists(ctx, id); err != nil {
				return err
			}
		}
		if !found {
			return invalidParams("webhook not found: " + id)
		}
	}
	return nil
}

func (s *Service) requireProject(ctx context.Context, projectID string) error {
	if projectID == "" {
		return invalidParams("projectId is required")
	}
	found, err := s.deps.ProjectExists(ctx, projectID)
	if err == nil && !found {
		return rpc.NewError(rpc.CodeNotFound, "project not found: "+projectID)
	}
	return err
}

// stored loads an automation and the rule it is stored as.
func (s *Service) stored(ctx context.Context, automationID string) (Automation, eventhub.Rule, error) {
	state, err := s.deps.Store.RuleState(ctx, automationID)
	if err != nil {
		return Automation{}, eventhub.Rule{}, toRPCError(err, automationID)
	}
	automation, err := automationOf(state)
	return automation, state.Rule, err
}

func invalidParams(message string) error {
	return rpc.NewError(rpc.CodeInvalidParams, message)
}

func toRPCError(err error, automationID string) error {
	if errors.Is(err, ErrAutomationNotFound) {
		return rpc.NewError(rpc.CodeNotFound, "automation not found: "+automationID)
	}
	if errors.Is(err, eventhub.ErrEventNotFound) {
		return rpc.NewError(rpc.CodeNotFound, err.Error())
	}
	if err != nil {
		return fmt.Errorf("automation %q: %w", automationID, err)
	}
	return nil
}
