package hook

import (
	"net/http"
	"strings"
	"yishan/apps/cli/internal/eventbus"
)

func isBrowserURLEvent(payload ingressEvent) bool {
	raw := strings.ToLower(strings.TrimSpace(payload.RawEventType))
	if raw != "openbrowserurl" {
		return false
	}
	if payload.Payload == nil {
		return false
	}
	return browserURL(payload) != ""
}

// browserURL returns the trimmed url of a browser-open hook payload.
func browserURL(payload ingressEvent) string {
	urlVal, _ := payload.Payload["url"].(string)
	return strings.TrimSpace(urlVal)
}

func (i *Ingress) handleBrowserURLEvent(w http.ResponseWriter, payload ingressEvent) {
	workspaceID := strings.TrimSpace(payload.WorkspaceID)
	tabID := strings.TrimSpace(payload.TabID)
	paneID := strings.TrimSpace(payload.PaneID)
	if workspaceID == "" || tabID == "" || paneID == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}

	urlVal := browserURL(payload)
	if urlVal == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}

	i.events.Publish(eventbus.Event{
		Topic: eventbus.TopicBrowserURLOpen,
		Payload: map[string]any{
			"url":         urlVal,
			"workspaceId": workspaceID,
			"tabId":       tabID,
			"paneId":      paneID,
		},
	})

	w.WriteHeader(http.StatusOK)
}
