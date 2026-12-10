// Package claudesettings reads how Yishan opens Claude Code: as a chat that
// the daemon runs through Claude's stream-json protocol (mode B, the
// default), or as interactive `claude` in a terminal (mode A). The desktop
// app keeps the choice in its preferences; the daemon reads it for the task
// runs it starts itself. Scheduled jobs always run one-shot `claude -p`.
package claudesettings

import (
	"context"
	"encoding/json"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/preferences"
)

// The desktop app's preference, shared with packages/core claudePreference.ts.
const (
	preferenceScope = "user"
	preferenceKey   = "claude.settings"
)

// OpenInTerminal is the stored value that opens Claude Code in a terminal;
// anything else opens a chat.
const OpenInTerminal = "terminal"

// OpensInTerminal reports whether the user chose to open Claude Code in a
// terminal. A missing store, a missing entry or an unreadable value all mean
// a chat.
func OpensInTerminal(ctx context.Context, store preferences.Store) bool {
	if store == nil {
		return false
	}
	pref, err := store.Get(ctx, preferenceScope, preferenceKey)
	if err != nil {
		log.Warn().Err(err).Msg("read the Claude Code settings; opening a chat")
		return false
	}
	if !pref.Found {
		return false
	}
	var settings struct {
		OpenIn string `json:"openIn"`
	}
	if err := json.Unmarshal(pref.Value, &settings); err != nil {
		log.Warn().Err(err).Msg("decode the Claude Code settings; opening a chat")
		return false
	}
	return settings.OpenIn == OpenInTerminal
}
