package app

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/preferences"
)

type fakePreferences map[string]string

func (f fakePreferences) Get(_ context.Context, _ string, key string) (preferences.Preference, error) {
	value, ok := f[key]
	if !ok {
		return preferences.Preference{}, nil
	}
	return preferences.Preference{Found: true, Value: json.RawMessage(value)}, nil
}

func (f fakePreferences) Set(
	context.Context, string, string, json.RawMessage, bool,
) (preferences.Preference, error) {
	return preferences.Preference{}, nil
}

func TestAutoFixEnabledUnlessTurnedOff(t *testing.T) {
	cases := map[string]struct {
		stored fakePreferences
		want   bool
	}{
		"no settings":      {fakePreferences{}, true},
		"other settings":   {fakePreferences{workspaceSettingsKey: `{"prefixMode":"user"}`}, true},
		"turned on":        {fakePreferences{workspaceSettingsKey: `{"isAutoFixEnabled":true}`}, true},
		"turned off":       {fakePreferences{workspaceSettingsKey: `{"isAutoFixEnabled":false}`}, false},
		"unreadable value": {fakePreferences{workspaceSettingsKey: `[]`}, true},
	}
	for name, tc := range cases {
		if got := autoFixEnabled(context.Background(), tc.stored); got != tc.want {
			t.Errorf("%s: autoFixEnabled = %v, want %v", name, got, tc.want)
		}
	}
	if !autoFixEnabled(context.Background(), nil) {
		t.Error("no preference store: want enabled")
	}
}
