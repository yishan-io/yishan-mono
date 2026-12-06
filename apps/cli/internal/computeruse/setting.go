package computeruse

import (
	"context"
	"encoding/json"
	"fmt"
)

// The computer use setting is a local setting in the "user" preferences
// scope, which every desktop setting uses: it depends on this machine's
// download and grants, not on a signed-in account.
const (
	preferenceScope = "user"
	preferenceKey   = "agent.computerUse"
)

// setting is the stored value. Computer use is off until turned on.
type setting struct {
	Enabled bool `json:"enabled"`
}

func (s *Service) loadSetting(ctx context.Context) (setting, error) {
	pref, err := s.deps.Preferences.Get(ctx, preferenceScope, preferenceKey)
	if err != nil {
		return setting{}, fmt.Errorf("read computer use setting: %w", err)
	}
	var stored setting
	if !pref.Found {
		return stored, nil
	}
	if err := json.Unmarshal(pref.Value, &stored); err != nil {
		return setting{}, fmt.Errorf("decode computer use setting: %w", err)
	}
	return stored, nil
}

func (s *Service) saveSetting(ctx context.Context, value setting) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("encode computer use setting: %w", err)
	}
	if _, err := s.deps.Preferences.Set(ctx, preferenceScope, preferenceKey, raw, false); err != nil {
		return fmt.Errorf("save computer use setting: %w", err)
	}
	return nil
}
