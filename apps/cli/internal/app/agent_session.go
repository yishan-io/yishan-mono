package app

import (
	"context"
	"fmt"
	"path/filepath"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/adapter/sqlite"
	"yishan/apps/cli/internal/agent/ys/credential"
	"yishan/apps/cli/internal/agent/ys/host"
	nodeagentsession "yishan/apps/cli/internal/node/agentsession"
)

// modelRefreshTimeout bounds the background model catalog refresh at start-up.
const modelRefreshTimeout = 60 * time.Second

// newAgentSessionService composes the Yishan agent: its SQLite-backed
// credentials (after the one-time API-key import), the agent host and the
// agentSession.* node service. It returns nil when cfg.AgentHome is empty, so
// the agent stays off in compositions that did not ask for it. A failure is
// logged and leaves the agent off; the rest of the daemon still starts.
func newAgentSessionService(cfg Config, workspaces nodeagentsession.WorkspaceResolver) *nodeagentsession.Service {
	if cfg.AgentHome == "" {
		return nil
	}
	service, err := composeAgentSession(context.Background(), cfg, workspaces)
	if err != nil {
		log.Warn().Err(err).Msg("Yishan agent is unavailable")
		return nil
	}
	return service
}

func composeAgentSession(ctx context.Context, cfg Config, workspaces nodeagentsession.WorkspaceResolver) (*nodeagentsession.Service, error) {
	backend := sqlite.NewAgentCredentialStore(cfg.Database)
	if cfg.AgentCredentialImport != "" {
		imported, err := credential.ImportAuthFile(ctx, backend, cfg.AgentCredentialImport)
		if err != nil {
			log.Warn().Err(err).Str("path", cfg.AgentCredentialImport).Msg("Yishan agent: API key import failed")
		} else if len(imported) > 0 {
			log.Info().Strs("providers", imported).Msg("Yishan agent: imported API keys")
		}
	}
	credentials, err := credential.Open(ctx, backend)
	if err != nil {
		return nil, fmt.Errorf("open agent credentials: %w", err)
	}
	agentHost, err := host.New(ctx, host.Options{
		AgentDir:          cfg.AgentHome,
		SessionsRoot:      filepath.Join(cfg.AgentHome, "sessions"),
		Credentials:       credentials,
		AllowModelNetwork: cfg.AgentModelNetwork,
	})
	if err != nil {
		return nil, fmt.Errorf("create agent host: %w", err)
	}
	if cfg.AgentModelNetwork {
		go refreshModels(agentHost)
	}
	return nodeagentsession.NewService(nodeagentsession.Deps{Host: agentHost, Workspaces: workspaces}), nil
}

// refreshModels fetches fresh model catalogs once, bounded by
// modelRefreshTimeout; the cached catalogs serve until it finishes.
func refreshModels(agentHost *host.Host) {
	ctx, cancel := context.WithTimeout(context.Background(), modelRefreshTimeout)
	defer cancel()
	if err := agentHost.RefreshModels(ctx); err != nil {
		log.Warn().Err(err).Msg("Yishan agent: model catalog refresh did not finish")
	}
}
