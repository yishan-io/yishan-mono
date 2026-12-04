package hook

import (
	"crypto/rand"
	"encoding/hex"
	"strings"
	"time"
)

func buildHookNotificationPayload(event normalizedEvent) map[string]any {
	// Ignore explicit TaskComplete events from plugins — they are task-level
	// notifications and should not be treated as session-level terminal events.
	if strings.Contains(strings.ToLower(event.rawEventType), "taskcomplete") {
		return nil
	}
	return StatusNotification(RunStatus{
		Agent:       event.agent,
		WorkspaceID: event.workspaceID,
		SessionKey:  event.sessionKey,
		EventType:   event.eventType,
		Failed:      isFailedHookEvent(strings.ToLower(event.rawEventType)),
	})
}

// RunStatus is a change in what an agent run does, as hooks and the built-in
// agent report it. EventType is "start", "wait_input" or "stop"; Failed marks
// a stop with an error. SessionKey is "workspaceId:tabId:paneId".
type RunStatus struct {
	Agent       string
	WorkspaceID string
	SessionKey  string
	EventType   string
	Failed      bool
}

// StatusNotification is the notification.event payload of a run status
// change: the desktop shows it and keeps the workspace's agent status from
// it. Other event types have none (nil).
func StatusNotification(event RunStatus) map[string]any {
	switch event.EventType {
	case "start":
		return hookNotificationPayload(
			event,
			"Run Started",
			"Workspace "+event.WorkspaceID+" is running.",
			"success",
			true,
			"",
		)
	case "wait_input":
		return hookNotificationPayload(
			event,
			"Input Required",
			"Workspace "+event.WorkspaceID+" is waiting for your approval or input.",
			"error",
			false,
			"pending-question",
		)
	case "stop":
		if event.Failed {
			return hookNotificationPayload(
				event,
				"Run Failed",
				"Workspace "+event.WorkspaceID+" has stopped with an error.",
				"error",
				false,
				"run-failed",
			)
		}
		return hookNotificationPayload(
			event,
			"Run Completed",
			"Workspace "+event.WorkspaceID+" has completed successfully.",
			"success",
			false,
			"run-finished",
		)
	default:
		return nil
	}
}

func hookNotificationPayload(
	event RunStatus,
	title string,
	body string,
	tone string,
	silent bool,
	notificationEventType string,
) map[string]any {
	payload := map[string]any{
		"id":          newHookEventID(),
		"title":       title,
		"body":        body,
		"tone":        tone,
		"createdAt":   time.Now().UTC().Format(time.RFC3339Nano),
		"agent":       event.Agent,
		"workspaceId": event.WorkspaceID,
		"silent":      silent,
		"observerStatus": map[string]string{
			"normalizedEventType": event.EventType,
			"sessionKey":          event.SessionKey,
		},
	}
	if notificationEventType != "" {
		payload["notificationEventType"] = notificationEventType
	}
	return payload
}

func newHookEventID() string {
	var bytes [8]byte
	if _, err := rand.Read(bytes[:]); err != nil {
		return "hook-" + time.Now().UTC().Format("20060102150405.000000000")
	}
	return "hook-" + hex.EncodeToString(bytes[:])
}
