// Package notification is the notify action of Automations: it tells the
// user that an automation ran. The desktop shows the rule's title and
// message; the phone (while the user is away) gets only the automation's
// name, since its text is written by the server.
package notification

import (
	"context"
	"encoding/json"
	"strings"

	"yishan/apps/cli/internal/automation/template"
	"yishan/apps/cli/internal/eventhub"
	eventbus "yishan/apps/cli/internal/events"
)

// Kind is the action kind rules name.
const Kind = "notify"

const (
	errorCodeConfig = "ACTION_CONFIG_INVALID"
	maxTitle        = 200
	maxBody         = 1000
)

// Config is the action_config of a notify rule.
type Config struct {
	Title   string `json:"title"`
	Message string `json:"message"`
}

// Notification is the automation.notification eventbus payload.
type Notification struct {
	AutomationID   string `json:"automationId"`
	AutomationName string `json:"automationName"`
	RunID          string `json:"runId"`
	Title          string `json:"title"`
	Body           string `json:"body"`
}

// Parse reads an automation.notification eventbus event.
func Parse(event eventbus.Event) (Notification, bool) {
	if event.Topic != eventbus.TopicAutomationNotification {
		return Notification{}, false
	}
	notification, ok := event.Payload.(Notification)
	return notification, ok
}

// Action runs notify rules.
type Action struct {
	events *eventbus.Hub
}

// New builds the notify action.
func New(events *eventbus.Hub) *Action {
	return &Action{events: events}
}

// Run publishes the notification; the desktop and the phone notifier pick
// it up. Its variables are filled in as plain text.
func (a *Action) Run(
	_ context.Context,
	rule eventhub.Rule,
	run eventhub.Run,
) eventhub.Result {
	var config Config
	if err := json.Unmarshal(rule.ActionConfig, &config); err != nil {
		return eventhub.Result{Status: eventhub.RunFailed, ErrorCode: errorCodeConfig,
			ErrorMessage: "the rule's notify settings cannot be read: " + err.Error()}
	}
	notification := Notification{
		AutomationID: rule.ID, AutomationName: rule.Name, RunID: run.ID,
		Title: clip(template.RenderText(config.Title, run), maxTitle),
		Body:  clip(template.RenderText(config.Message, run), maxBody),
	}
	if notification.Title == "" {
		notification.Title = rule.Name
	}
	if a.events != nil {
		a.events.Publish(eventbus.Event{Topic: eventbus.TopicAutomationNotification, Payload: notification})
	}
	body := notification.Title
	if notification.Body != "" {
		body += "\n" + notification.Body
	}
	return eventhub.Result{Status: eventhub.RunSucceeded, ResponseBody: body}
}

func clip(text string, maxRunes int) string {
	text = strings.TrimSpace(text)
	if runes := []rune(text); len(runes) > maxRunes {
		return string(runes[:maxRunes-1]) + "…"
	}
	return text
}
