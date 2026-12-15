package points

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/apperror"
)

// The points settings live in the account's preferences table.
const (
	configScope = "account"
	configKey   = "points.config"
)

// Config are the points settings.
type Config struct {
	// Enabled lets chats be read; on by default.
	Enabled bool `json:"enabled"`
	// Model is "provider/id"; empty for the Yishan agent's default model.
	Model string `json:"model"`
}

// defaultConfig is used without a stored one.
var defaultConfig = Config{Enabled: true}

// UpdateConfigParams change the settings; a field left out keeps its value.
type UpdateConfigParams struct {
	Enabled *bool   `json:"enabled,omitempty"`
	Model   *string `json:"model,omitempty"`
}

// GetConfig returns the settings.
func (s *Service) GetConfig(ctx context.Context) (Config, error) {
	return s.config(ctx), nil
}

// UpdateConfig changes the settings and returns them.
func (s *Service) UpdateConfig(ctx context.Context, req UpdateConfigParams) (Config, error) {
	cfg := s.config(ctx)
	if req.Enabled != nil {
		cfg.Enabled = *req.Enabled
	}
	if req.Model != nil {
		cfg.Model = *req.Model
	}
	if s.deps.Preferences == nil {
		return Config{}, apperror.New(apperror.ToolUnavailable, "points settings cannot be saved in this daemon")
	}
	raw, err := json.Marshal(cfg)
	if err != nil {
		return Config{}, fmt.Errorf("encode points settings: %w", err)
	}
	if _, err := s.deps.Preferences.Set(ctx, configScope, configKey, raw, false); err != nil {
		return Config{}, fmt.Errorf("save points settings: %w", err)
	}
	return cfg, nil
}

// config reads the stored settings; a missing or unreadable value means the
// defaults.
func (s *Service) config(ctx context.Context) Config {
	if s.deps.Preferences == nil {
		return defaultConfig
	}
	pref, err := s.deps.Preferences.Get(ctx, configScope, configKey)
	if err != nil || !pref.Found {
		if err != nil {
			log.Warn().Err(err).Msg("read points settings; using defaults")
		}
		return defaultConfig
	}
	cfg := defaultConfig
	if err := json.Unmarshal(pref.Value, &cfg); err != nil {
		log.Warn().Err(err).Msg("decode points settings; using defaults")
		return defaultConfig
	}
	return cfg
}
