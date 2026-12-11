package memory

import (
	"context"
	"encoding/json"

	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/rpc"

	"github.com/rs/zerolog/log"
)

// The memory settings live in the account's preferences table.
const (
	configPreferenceScope = "account"
	configPreferenceKey   = "memory.summarizer"
)

// storedConfig is the stored memory settings. Extraction is always on; an
// "enabled" field an older version stored is ignored.
type storedConfig struct {
	Model string `json:"model"`
}

// LoadConfig reads the stored memory settings. A missing store, a missing
// entry or an unreadable value all mean the defaults (the agent's default
// model).
func LoadConfig(ctx context.Context, store preferences.Store) Config {
	if store == nil {
		return Config{}
	}
	pref, err := store.Get(ctx, configPreferenceScope, configPreferenceKey)
	if err != nil || !pref.Found {
		if err != nil {
			log.Warn().Err(err).Msg("read memory config; using defaults")
		}
		return Config{}
	}
	var stored storedConfig
	if err := json.Unmarshal(pref.Value, &stored); err != nil {
		log.Warn().Err(err).Msg("decode memory config; using defaults")
		return Config{}
	}
	return Config{Model: stored.Model}
}

func saveConfig(ctx context.Context, store preferences.Store, cfg Config) error {
	raw, err := json.Marshal(storedConfig{Model: cfg.Model})
	if err != nil {
		return err
	}
	_, err = store.Set(ctx, configPreferenceScope, configPreferenceKey, raw, false)
	return err
}

// ConfigResult is the memory configuration exposed to desktop clients.
type ConfigResult struct {
	Model string `json:"model"`
}

// Register binds the memory methods. A nil service registers them for
// contract generation and answers "not available".
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodMemoryGetConfig, s.configRPC)
	rpc.Register(router, rpc.MethodMemoryUpdateConfig, s.setConfigRPC)
	s.registerEntries(router)
	s.registerFolders(router)
}

func (s *Service) configRPC(context.Context) (ConfigResult, error) {
	if s == nil {
		return ConfigResult{}, errUnavailable
	}
	cfg := s.Config()
	log.Debug().Str("model", cfg.Model).Msg("memory config requested")
	return ConfigResult{Model: cfg.Model}, nil
}

func (s *Service) setConfigRPC(ctx context.Context, req rpc.MemoryUpdateConfigParams) (rpc.OKResult, error) {
	if s == nil {
		return rpc.OKResult{}, errUnavailable
	}
	cfg := s.Config()
	cfg.Model = req.Model
	if s.preferences != nil {
		if err := saveConfig(ctx, s.preferences, cfg); err != nil {
			return rpc.OKResult{}, rpc.NewError(rpc.CodeServerError, "persist memory config: "+err.Error())
		}
	}
	s.UpdateConfig(cfg)
	log.Debug().Str("model", cfg.Model).Msg("memory config updated")
	return rpc.OKResult{OK: true}, nil
}
