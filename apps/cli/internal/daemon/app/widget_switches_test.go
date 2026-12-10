package app

import (
	"encoding/json"
	"testing"
)

func TestWidgetEnabled_OnUnlessTurnedOff(t *testing.T) {
	for value, want := range map[string]bool{
		`{"isEnabled":false}`: false,
		`{"isEnabled":true}`:  true,
		`{}`:                  true,
		`null`:                true,
		`"bad"`:               true,
	} {
		if got := widgetEnabled(json.RawMessage(value)); got != want {
			t.Errorf("widgetEnabled(%s) = %v, want %v", value, got, want)
		}
	}
}

func TestWidgetSwitches_OnSetAppliesOnlyItsKeys(t *testing.T) {
	var applied []bool
	switches := widgetSwitches{usageWidgetKey: func(enabled bool) { applied = append(applied, enabled) }}
	switches.onSet(widgetPreferenceScope, usageWidgetKey, json.RawMessage(`{"isEnabled":false}`))
	switches.onSet(widgetPreferenceScope, "link.settings", json.RawMessage(`{"isEnabled":true}`))
	switches.onSet("other", usageWidgetKey, json.RawMessage(`{"isEnabled":true}`))
	if len(applied) != 1 || applied[0] {
		t.Errorf("applied = %v, want one switch off", applied)
	}
}
