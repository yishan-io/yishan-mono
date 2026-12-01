package memory

import (
	"context"

	"github.com/rs/zerolog/log"
	"github.com/spf13/viper"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/rpc"
)

// MemoryConfigResult is the memory configuration exposed to desktop clients.
type MemoryConfigResult struct {
	Enabled              bool `json:"enabled"`
	DisableProjectMemory bool `json:"disableProjectMemory"`
	DisablePersona       bool `json:"disablePersona"`
	PersonaEnabled       bool `json:"personaEnabled"`
	// AgentKind stays fixed until desktops that read it have been replaced.
	AgentKind string `json:"agentKind"`
	Model     string `json:"model"`
}

// RegisterConfigRPC binds the memory configuration methods.
func (s *Service) RegisterConfigRPC(router *rpc.Router, settingsPath string) {
	rpc.RegisterNoParams(router, rpc.MethodMemoryGetConfig, s.configRPC)
	rpc.Register(router, rpc.MethodMemoryUpdateConfig,
		func(ctx context.Context, req rpc.MemoryUpdateConfigParams) (rpc.OKResult, error) {
			return s.setConfigRPC(ctx, req, settingsPath)
		})
}

func (s *Service) configRPC(context.Context) (MemoryConfigResult, error) {
	if s == nil {
		return MemoryConfigResult{}, rpc.NewRPCError(rpc.CodeServerError, "memory service not available")
	}
	cfg := s.GetConfig()
	log.Debug().
		Bool("enabled", cfg.Enabled).
		Bool("disableProjectMemory", cfg.DisableProjectMemory).
		Bool("disablePersona", cfg.DisablePersona).
		Str("model", cfg.Model).
		Msg("memory config requested")
	return MemoryConfigResult{
		Enabled:              cfg.Enabled,
		DisableProjectMemory: cfg.DisableProjectMemory,
		DisablePersona:       cfg.DisablePersona,
		PersonaEnabled:       s.PersonaEnabled(),
		AgentKind:            "pi",
		Model:                cfg.Model,
	}, nil
}

func (s *Service) setConfigRPC(
	_ context.Context, req rpc.MemoryUpdateConfigParams, settingsPath string,
) (rpc.OKResult, error) {
	if s == nil {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeServerError, "memory service not available")
	}
	cfg := s.GetConfig()
	cfg.Enabled = req.Enabled
	cfg.Model = req.Model
	if settingsPath != "" {
		if err := config.UpdateSettings(settingsPath, func(v *viper.Viper) {
			v.Set("memory.summarizer.enabled", cfg.Enabled)
			v.Set("memory.summarizer.model", cfg.Model)
		}); err != nil {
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
