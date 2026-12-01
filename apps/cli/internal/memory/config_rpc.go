package memory

import (
	"context"
	"encoding/json"

	"github.com/rs/zerolog/log"
	"yishan/apps/cli/internal/memory/summarize"
	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/rpc"
)

// The summarizer settings live in the account's preferences table.
const (
	configPreferenceScope = "account"
	configPreferenceKey   = "memory.summarizer"
)

type storedConfig struct {
	Enabled bool   `json:"enabled"`
	Model   string `json:"model"`
}

// LoadConfig reads the stored summarizer settings. A missing store, a missing
// entry or an unreadable value all mean the defaults (summarizer off).
func LoadConfig(ctx context.Context, store preferences.PreferenceStore) summarize.SummarizerConfig {
	if store == nil {
		return summarize.SummarizerConfig{}
	}
	pref, err := store.Get(ctx, configPreferenceScope, configPreferenceKey)
	if err != nil || !pref.Found {
		if err != nil {
			log.Warn().Err(err).Msg("read memory config; using defaults")
		}
		return summarize.SummarizerConfig{}
	}
	var stored storedConfig
	if err := json.Unmarshal(pref.Value, &stored); err != nil {
		log.Warn().Err(err).Msg("decode memory config; using defaults")
		return summarize.SummarizerConfig{}
	}
	return summarize.SummarizerConfig{Enabled: stored.Enabled, Model: stored.Model}
}

func saveConfig(ctx context.Context, store preferences.PreferenceStore, cfg summarize.SummarizerConfig) error {
	raw, err := json.Marshal(storedConfig{Enabled: cfg.Enabled, Model: cfg.Model})
	if err != nil {
		return err
	}
	_, err = store.Set(ctx, configPreferenceScope, configPreferenceKey, raw, false)
	return err
}

// MemoryConfigResult is the memory configuration exposed to desktop clients.
type MemoryConfigResult struct {
	Enabled        bool `json:"enabled"`
	PersonaEnabled bool `json:"personaEnabled"`
	// AgentKind stays fixed until desktops that read it have been replaced.
	AgentKind string `json:"agentKind"`
	Model     string `json:"model"`
}

// RegisterConfigRPC binds the memory configuration methods.
func (s *Service) RegisterConfigRPC(router *rpc.Router, store preferences.PreferenceStore) {
	rpc.RegisterNoParams(router, rpc.MethodMemoryGetConfig, s.configRPC)
	rpc.Register(router, rpc.MethodMemoryUpdateConfig,
		func(ctx context.Context, req rpc.MemoryUpdateConfigParams) (rpc.OKResult, error) {
			return s.setConfigRPC(ctx, req, store)
		})
}

func (s *Service) configRPC(context.Context) (MemoryConfigResult, error) {
	if s == nil {
		return MemoryConfigResult{}, rpc.NewRPCError(rpc.CodeServerError, "memory service not available")
	}
	cfg := s.GetConfig()
	log.Debug().
		Bool("enabled", cfg.Enabled).
		Str("model", cfg.Model).
		Msg("memory config requested")
	return MemoryConfigResult{
		Enabled:        cfg.Enabled,
		PersonaEnabled: s.PersonaEnabled(),
		AgentKind:      "pi",
		Model:          cfg.Model,
	}, nil
}

func (s *Service) setConfigRPC(
	ctx context.Context, req rpc.MemoryUpdateConfigParams, store preferences.PreferenceStore,
) (rpc.OKResult, error) {
	if s == nil {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeServerError, "memory service not available")
	}
	cfg := s.GetConfig()
	cfg.Enabled = req.Enabled
	cfg.Model = req.Model
	if store != nil {
		if err := saveConfig(ctx, store, cfg); err != nil {
			return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeServerError, "persist memory config: "+err.Error())
		}
	}
	s.UpdateSummarizerConfig(cfg)
	log.Debug().
		Bool("enabled", cfg.Enabled).
		Str("model", cfg.Model).
		Msg("memory config updated")
	return rpc.OKResult{OK: true}, nil
}
