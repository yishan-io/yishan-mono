package app

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/adapter/sqlite"
	piauth "yishan/apps/cli/internal/agent/auth"
	"yishan/apps/cli/internal/agent/ys/credential"
	"yishan/apps/cli/internal/agent/ys/host"
	nodeagent "yishan/apps/cli/internal/node/agent"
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
	backend, err := sealedCredentialBackend(ctx, cfg)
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
	agentHost, err := host.New(ctx, host.Options{
		AgentDir:          cfg.AgentHome,
		SessionsRoot:      filepath.Join(cfg.AgentHome, "sessions"),
		Credentials:       credentials,
		AllowModelNetwork: cfg.AgentModelNetwork,
		DeviceID:          cfg.NodeID,
	})
	if err != nil {
		return nil, fmt.Errorf("create agent host: %w", err)
	}
	if cfg.AgentModelNetwork {
		go refreshModels(agentHost)
	}
	return nodeagentsession.NewService(nodeagentsession.Deps{Host: agentHost, Workspaces: workspaces}), nil
}

// importPiCredentials takes over pi's credentials once: API keys are copied,
// and subscription sign-ins are moved (removed from pi's auth.json), since a
// refresh token cannot be shared. Failures are logged; the agent still starts.
func importPiCredentials(ctx context.Context, backend *credential.SealedBackend, path string) {
	imported, err := credential.ImportAuthFile(ctx, backend, path)
	if err != nil {
		log.Warn().Err(err).Str("path", path).Msg("Yishan agent: API key import failed")
	} else if len(imported) > 0 {
		log.Info().Strs("providers", imported).Msg("Yishan agent: imported API keys")
	}
	if _, err := credential.MoveOAuthCredentials(ctx, backend, piauth.NewStore(filepath.Dir(path)), path); err != nil {
		log.Warn().Err(err).Str("path", path).Msg("Yishan agent: subscription sign-in move failed")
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
func sealedCredentialBackend(ctx context.Context, cfg Config) (*credential.SealedBackend, error) {
	raw := sqlite.NewAgentCredentialStore(cfg.Database)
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
// modelRefreshTimeout; the cached catalogs serve until it finishes.
func refreshModels(agentHost *host.Host) {
	ctx, cancel := context.WithTimeout(context.Background(), modelRefreshTimeout)
	defer cancel()
	if err := agentHost.RefreshModels(ctx); err != nil {
		log.Warn().Err(err).Msg("Yishan agent: model catalog refresh did not finish")
	}
}

// workspaceAgentCleanup is the handle of one workspace close across both
// agents: the pi service's own handle, and whether the Yishan agent began.
type workspaceAgentCleanup struct {
	workspaceID string
	pi          *nodeagent.WorkspaceAgentCleanup
	ysBegan     bool
}

// workspaceAgentCleanupLifecycle stops the agents of a closing workspace: the
// pi sessions through their own two-phase cleanup, then the Yishan agent's
// sessions, which also refuses new ones there until the close finishes.
func workspaceAgentCleanupLifecycle(agentSvc *nodeagent.Service, ys *nodeagentsession.Service) (func(context.Context, string) (any, error), func(any), func(any)) {
	begin := func(ctx context.Context, workspaceID string) (any, error) {
		piHandle, piErr := agentSvc.BeginWorkspaceAgentCleanup(ctx, workspaceID)
		handle := &workspaceAgentCleanup{workspaceID: workspaceID, pi: piHandle}
		var ysErr error
		if ys != nil {
			ysErr, handle.ysBegan = ys.BeginWorkspaceCleanup(ctx, workspaceID), true
		}
		return handle, errors.Join(piErr, ysErr)
	}
	finish := func(handle any, piFinish func(*nodeagent.WorkspaceAgentCleanup)) {
		cleanup, ok := handle.(*workspaceAgentCleanup)
		if !ok {
			return
		}
		piFinish(cleanup.pi)
		if cleanup.ysBegan {
			ys.FinishWorkspaceCleanup(cleanup.workspaceID)
		}
	}
	abort := func(handle any) { finish(handle, agentSvc.AbortWorkspaceAgentCleanup) }
	commit := func(handle any) { finish(handle, agentSvc.CommitWorkspaceAgentCleanup) }
	return begin, abort, commit
}
