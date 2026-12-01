package app

import (
	"context"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/credential"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	credentialstore "yishan/apps/cli/internal/nativeagent/store"
)

// modelRefreshTimeout bounds the background model catalog refresh at start-up.
const modelRefreshTimeout = 60 * time.Second

// newNativeAgent composes the Yishan agent: its SQLite-backed credentials
// (after the one-time import of pi's credentials), the agent host and the
// agentSession.* service. It returns nil when cfg.AgentHome is empty, so the
// agent stays off in compositions that did not ask for it. A failure is
// logged and leaves the agent off; the rest of the daemon still starts.
func newNativeAgent(
	cfg Config, st stores, workspaces nativeagentsvc.WorkspaceResolver, lc *lifecycle,
) *nativeagentsvc.Service {
	if cfg.AgentHome == "" {
		return nil
	}
	agent, err := composeNativeAgent(context.Background(), cfg, st.AgentCredentials)
	if err != nil {
		log.Warn().Err(err).Msg("Yishan agent is unavailable")
		return nil
	}
	service := nativeagentsvc.NewService(nativeagentsvc.Deps{Agent: agent, Workspaces: workspaces})
	lc.OnStop(service.Shutdown)
	if cfg.AgentModelNetwork {
		ctx, cancel := context.WithCancel(context.Background())
		lc.OnStart("Yishan agent model refresh", func() error { go refreshModels(ctx, agent); return nil })
		lc.OnStop(cancel)
	}
	return service
}

func composeNativeAgent(
	ctx context.Context, cfg Config, stored *credentialstore.Credentials,
) (*nativeagent.Agent, error) {
	backend, err := sealedCredentialBackend(ctx, cfg, stored)
	if err != nil {
		return nil, err
	}
	if cfg.AgentCredentialImport != "" {
		importPiCredentials(ctx, backend, cfg.AgentCredentialImport)
	}
	credentials, err := credential.Open(ctx, backend)
	if err != nil {
		return nil, fmt.Errorf("open agent credentials: %w", err)
	}
	agent, err := nativeagent.New(ctx, nativeagent.Options{
		AgentDir:          cfg.AgentHome,
		SessionsRoot:      nativeagent.SessionsDir(cfg.AgentHome),
		Credentials:       credentials,
		AllowModelNetwork: cfg.AgentModelNetwork,
		DeviceID:          cfg.NodeID,
	})
	if err != nil {
		return nil, fmt.Errorf("create agent host: %w", err)
	}
	return agent, nil
}

// importPiCredentials copies pi's API keys and sign-ins, read-only, while the
// agent has no credentials of its own. Failures are logged; the agent still
// starts.
func importPiCredentials(ctx context.Context, backend *credential.SealedBackend, path string) {
	imported, err := credential.ImportAuthFile(ctx, backend, path)
	if err != nil {
		log.Warn().Err(err).Str("path", path).Msg("Yishan agent: credential import failed")
	} else if len(imported) > 0 {
		log.Info().Strs("providers", imported).Msg("Yishan agent: imported pi credentials")
	}
}

// The credential key is one per OS user: a keyring item under this service
// and account, or a key file in the agent home.
const (
	credentialKeyService = "Yishan Agent"
	credentialKeyAccount = "credential-key"
)

// sealedCredentialBackend encrypts the agent's stored credentials with the
// user's credential key, kept in the keyring or, without one, in a 0600 file
// in the agent home.
func sealedCredentialBackend(
	ctx context.Context, cfg Config, raw *credentialstore.Credentials,
) (*credential.SealedBackend, error) {
	stored, err := raw.LoadAll(ctx)
	if err != nil {
		return nil, fmt.Errorf("read agent credentials: %w", err)
	}
	opts := credential.KeyOptions{
		Service:   credentialKeyService,
		Account:   credentialKeyAccount,
		FilePath:  filepath.Join(cfg.AgentHome, "credentials.key"),
		HasSealed: slices.ContainsFunc(slices.Collect(maps.Values(stored)), credential.IsSealed),
	}
	if cfg.AgentCredentialKeyring {
		opts.Keyring = credential.OSKeyring{}
	}
	key, source, err := credential.LoadKey(opts)
	if err != nil {
		return nil, fmt.Errorf("agent credential key: %w", err)
	}
	log.Debug().Str("source", string(source)).Msg("Yishan agent: credential key loaded")
	cipher, err := credential.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return credential.NewSealedBackend(raw, cipher), nil
}

// refreshModels fetches fresh model catalogs once, bounded by
// modelRefreshTimeout and by the daemon stopping; the cached catalogs serve
// until it finishes.
func refreshModels(ctx context.Context, agent *nativeagent.Agent) {
	ctx, cancel := context.WithTimeout(ctx, modelRefreshTimeout)
	defer cancel()
	if err := agent.Providers().RefreshModels(ctx); err != nil {
		log.Warn().Err(err).Msg("Yishan agent: model catalog refresh did not finish")
	}
}
