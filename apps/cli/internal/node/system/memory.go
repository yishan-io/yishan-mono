package system

import (
	"context"

	"github.com/rs/zerolog/log"
	"github.com/spf13/viper"
	"yishan/apps/cli/internal/memory"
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

func (s *Service) memoryService() (*memory.Service, error) {
	if s.deps.Memory == nil {
		return nil, rpc.NewRPCError(rpc.CodeServerError, "memory service not available")
	}
	return s.deps.Memory, nil
}

func (s *Service) Config(ctx context.Context) (MemoryConfigResult, error) {
	memSvc, err := s.memoryService()
	if err != nil {
		return MemoryConfigResult{}, err
	}
	cfg := memSvc.GetConfig()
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
		PersonaEnabled:       memSvc.PersonaEnabled(),
		AgentKind:            "pi",
		Model:                cfg.Model,
	}, nil
}

func (s *Service) SetConfig(ctx context.Context, req rpc.MemoryUpdateConfigParams) (rpc.OKResult, error) {
	memSvc, err := s.memoryService()
	if err != nil {
		return rpc.OKResult{}, err
	}
	cfg := memSvc.GetConfig()
	cfg.Enabled = req.Enabled
	cfg.Model = req.Model
	if s.deps.SettingsPath != "" {
		if err := config.UpdateSettings(s.deps.SettingsPath, func(v *viper.Viper) {
			v.Set("memory.summarizer.enabled", cfg.Enabled)
			v.Set("memory.summarizer.model", cfg.Model)
		}); err != nil {
			return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeServerError, "persist memory config: "+err.Error())
		}
	}
	memSvc.UpdateSummarizerConfig(cfg)
	log.Debug().
		Bool("enabled", cfg.Enabled).
		Str("model", cfg.Model).
		Msg("memory config updated")
	return rpc.OKResult{OK: true}, nil
}
