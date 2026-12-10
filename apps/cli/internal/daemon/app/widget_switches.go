package app

import (
	"context"
	"encoding/json"

	preferencestore "yishan/apps/cli/internal/preferences/store"
)

// The desktop app keeps a switch for each title-bar widget under these
// preferences. A widget is on unless its preference holds isEnabled: false;
// turning one off also stops the daemon work behind it.
const (
	widgetPreferenceScope = "user"
	usageWidgetKey        = "subscriptionUsage.settings"
	portsWidgetKey        = "terminal.ports.settings"
)

// widgetSwitches hands each widget switch, by its preference key, to the
// daemon work behind the widget.
type widgetSwitches map[string]func(enabled bool)

// loadStored applies the stored switches, so they hold after a daemon restart
// with no desktop app attached.
func (w widgetSwitches) loadStored(ctx context.Context, store *preferencestore.Preferences) {
	if store == nil {
		return
	}
	for key, apply := range w {
		stored, err := store.Get(ctx, widgetPreferenceScope, key)
		if err != nil || !stored.Found {
			continue
		}
		apply(widgetEnabled(stored.Value))
	}
}

// onSet applies a switch the desktop app just changed.
func (w widgetSwitches) onSet(scope, key string, value json.RawMessage) {
	if scope != widgetPreferenceScope {
		return
	}
	if apply, ok := w[key]; ok {
		apply(widgetEnabled(value))
	}
}

// widgetEnabled reads a widget switch; anything but isEnabled: false is on.
func widgetEnabled(value json.RawMessage) bool {
	var settings struct {
		IsEnabled *bool `json:"isEnabled"`
	}
	if json.Unmarshal(value, &settings) != nil || settings.IsEnabled == nil {
		return true
	}
	return *settings.IsEnabled
}
