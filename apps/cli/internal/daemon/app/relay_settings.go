package app

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/rs/zerolog/log"

	preferencestore "yishan/apps/cli/internal/preferences/store"
)

// The remote access setting is a local setting in the "user" preferences
// scope, like every desktop setting: it belongs to this machine, not to the
// signed-in account. Remote access is off until turned on.
const (
	remoteAccessScope = "user"
	remoteAccessKey   = "relay.remoteAccess"
)

type remoteAccessSetting struct {
	Enabled bool `json:"enabled"`
}

// relaySettings keeps the relay client's remote access setting in the
// daemon preferences.
type relaySettings struct {
	store *preferencestore.Preferences
}

// loadRemoteAccess reads the stored setting. A missing or unreadable value
// means off.
func (r relaySettings) loadRemoteAccess(ctx context.Context) bool {
	if r.store == nil {
		return false
	}
	pref, err := r.store.Get(ctx, remoteAccessScope, remoteAccessKey)
	if err != nil {
		log.Warn().Err(err).Msg("read remote access setting; keeping remote access off")
		return false
	}
	if !pref.Found {
		return false
	}
	var setting remoteAccessSetting
	if err := json.Unmarshal(pref.Value, &setting); err != nil {
		log.Warn().Err(err).Msg("decode remote access setting; keeping remote access off")
		return false
	}
	return setting.Enabled
}

// SaveRemoteAccess implements relay.SettingStore.
func (r relaySettings) SaveRemoteAccess(ctx context.Context, enabled bool) error {
	if r.store == nil {
		return fmt.Errorf("preference store is unavailable")
	}
	raw, err := json.Marshal(remoteAccessSetting{Enabled: enabled})
	if err != nil {
		return fmt.Errorf("encode remote access setting: %w", err)
	}
	if _, err := r.store.Set(ctx, remoteAccessScope, remoteAccessKey, raw, false); err != nil {
		return fmt.Errorf("save remote access setting: %w", err)
	}
	return nil
}
