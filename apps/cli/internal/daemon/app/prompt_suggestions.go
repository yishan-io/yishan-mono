package app

import (
	"context"
	"encoding/json"

	preferencestore "yishan/apps/cli/internal/preferences/store"
)

// chatPreferenceKey holds the desktop's agent chat settings, among them
// whether chats suggest the user's next prompt.
const chatPreferenceKey = "agentChat.settings"

// promptSuggestionsOf reads, at each use, whether the user turned prompt
// suggestions on. They are off unless the preference holds
// promptSuggestions: true, as each costs a model request.
func promptSuggestionsOf(store *preferencestore.Preferences) func() bool {
	if store == nil {
		return nil
	}
	return func() bool {
		stored, err := store.Get(context.Background(), widgetPreferenceScope, chatPreferenceKey)
		if err != nil || !stored.Found {
			return false
		}
		var settings struct {
			PromptSuggestions bool `json:"promptSuggestions"`
		}
		return json.Unmarshal(stored.Value, &settings) == nil && settings.PromptSuggestions
	}
}
