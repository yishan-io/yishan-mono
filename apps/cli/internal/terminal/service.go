package terminal

import (
	"yishan/apps/cli/internal/events"
)

// WorkspaceResolver looks up the path and ownership of an open workspace.
type WorkspaceResolver func(workspaceID string) (path, projectID, orgID string, err error)

// Deps are the explicit dependencies of the terminal application service.
type Deps struct {
	Workspace WorkspaceResolver
	Terminals *Manager
	Events    *eventbus.Hub
}

// Service implements the terminal.* RPC namespace. Each method is named after the wire
// method tail; the service type already carries the namespace.
type Service struct {
	deps Deps
}

// NewService builds the terminal application service and wires terminal
// lifecycle events into the frontend event hub.
func NewService(deps Deps) *Service {
	service := &Service{deps: deps}
	WireTerminalListeners(deps.Terminals, deps.Events)
	return service
}

// WireTerminalListeners forwards terminal lifecycle events into the frontend
// event hub. Exported so test harnesses that construct services directly can
// wire the same glue the composition root wires.
func WireTerminalListeners(terminals *Manager, events *eventbus.Hub) {
	if terminals == nil || events == nil {
		return
	}
	terminals.SetPortsChangedListener(func(ports []DetectedPort) {
		events.Publish(eventbus.Event{
			Topic: eventbus.TopicTerminalDetectedPortsChange,
			Payload: map[string]any{
				"ports": ports,
			},
		})
	})
	terminals.SetSessionsChangedListener(func(event SessionLifecycleEvent) {
		events.Publish(eventbus.Event{
			Topic: eventbus.TopicTerminalSessionChanged,
			Payload: map[string]any{
				"action":      event.Action,
				"sessionId":   event.SessionID,
				"workspaceId": event.WorkspaceID,
				"tabId":       event.TabID,
				"paneId":      event.PaneID,
				"title":       event.Title,
				"agentKind":   event.AgentKind,
				"pid":         event.PID,
				"status":      event.Status,
				"startedAt":   event.StartedAt,
			},
		})
	})
}
