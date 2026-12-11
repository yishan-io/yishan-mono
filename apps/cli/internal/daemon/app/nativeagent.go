package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/hook"
	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/computeruse"
	"yishan/apps/cli/internal/computeruse/ocu"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/credential"
	"yishan/apps/cli/internal/nativeagent/defaultmodel"
	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
	"yishan/apps/cli/internal/nativeagent/ext/providerobserver"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/nativeagent/session"
	credentialstore "yishan/apps/cli/internal/nativeagent/store"
	"yishan/apps/cli/internal/platform/config"
)

// modelRefreshTimeout bounds the background model catalog refresh at start-up.
const modelRefreshTimeout = 60 * time.Second

// newNativeAgent composes the Yishan agent: its SQLite-backed credentials
// (after the one-time import of pi's credentials), the agent host and the
// agentSession.* service. It returns nil when cfg.AgentHome is empty, so the
// agent stays off in compositions that did not ask for it. A failure is
// logged and returned as why the agent is off; the rest of the daemon still
// starts.
func newNativeAgent(
	cfg Config, in infra, st stores, svc *services, lc *lifecycle,
) (*nativeagentsvc.Service, *nativeagent.Agent, error) {
	workspaces := svc.Workspaces
	if cfg.AgentHome == "" {
		return nil, nil, nil
	}
	tools := nativeagent.Tools{CodeGraph: nativeagent.CodeGraph()}
	if svc.LocalTasks != nil { // a nil service must not become a non-nil interface
		tools.Tasks = svc.LocalTasks
	}
	if svc.Memory != nil {
		tools.Memory = svc.Memory
	}
	if svc.Automations != nil {
		tools.Automations = svc.Automations
	}
	if svc.Browser != nil {
		tools.Browser = svc.Browser
	}
	if svc.Projects != nil && svc.Workspaces != nil {
		tools.Workspaces = agentWorkspaces{projects: svc.Projects, workspaces: svc.Workspaces, events: in.Events}
		tools.PullRequests = agentPullRequests{workspaces: svc.Workspaces}
	}
	hooks := agentHooks{tools: tools, defaultModel: defaultModelOf(st), builtinMCP: builtinMCP(svc.ComputerUse)}
	if svc.SubscriptionUsage != nil {
		hooks.providerObserver = observeCodexUsage(svc.SubscriptionUsage)
	}
	agent, err := composeNativeAgent(context.Background(), cfg, st.AgentCredentials, hooks)
	if err != nil {
		log.Warn().Err(err).Msg("Yishan agent is unavailable")
		return nil, nil, err
	}
	activity := agentActivity{runNotifier: runNotifier{events: in.Events}, runFinished: svc.extractAfterRun}
	if st.TokenUsage != nil {
		activity.usage = newUsageBatcher(st.TokenUsage, workspaces)
		startUsageBatcher(activity.usage, lc) // registered first, so it stops after the sessions
	}
	service := nativeagentsvc.NewService(nativeagentsvc.Deps{
		Agent: agent, Workspaces: workspaces, Activity: activity, Claude: claudeChatLauncher(cfg.WSEndpoint),
	})
	lc.OnStop(service.Shutdown)
	if cfg.AgentModelNetwork {
		ctx, cancel := context.WithCancel(context.Background())
		lc.OnStart("Yishan agent model refresh", func() error { go refreshModels(ctx, agent); return nil })
		lc.OnStop(cancel)
	}
	return service, agent, nil
}

// nativeAgentRPC serves agentSession.*: while the agent is off for a reason,
// a service whose every call fails with it.
func (svc *services) nativeAgentRPC() *nativeagentsvc.Service {
	if svc.NativeAgent == nil && svc.NativeAgentOff != nil {
		return nativeagentsvc.Unavailable(svc.NativeAgentOff)
	}
	return svc.NativeAgent
}

// agentActivity sends the Yishan agent's activity to the daemon's
// notifications and token usage.
type agentActivity struct {
	runNotifier
	usage *usageBatcher // nil without a database
	// runFinished is told every run change, for memory extraction.
	runFinished func(nativeagentsvc.RunChange)
}

func (a agentActivity) MessageUsed(use nativeagentsvc.MessageUse) {
	if a.usage != nil {
		a.usage.add(use)
	}
}

// RunChanged also writes the usage of a run that ended.
func (a agentActivity) RunChanged(change nativeagentsvc.RunChange) {
	a.runNotifier.RunChanged(change)
	if a.runFinished != nil {
		a.runFinished(change)
	}
	if a.usage != nil && (change.State == nativeagentsvc.RunFinished || change.State == nativeagentsvc.RunFailed) {
		a.usage.flushSoon()
	}
}

func startUsageBatcher(batcher *usageBatcher, lc *lifecycle) {
	ctx, cancel := context.WithCancel(context.Background())
	started := false // start and stop run on one goroutine
	lc.OnStart("Yishan agent token usage", func() error {
		started = true
		go batcher.run(ctx)
		return nil
	})
	lc.OnStop(func() {
		cancel()
		if started {
			<-batcher.stopped // the last answers are written
		}
	})
}

// runNotifier publishes the Yishan agent's run state changes as the same
// notifications agent hooks produce, so the desktop shows them alike.
type runNotifier struct{ events *eventbus.Hub }

var runEventTypes = map[nativeagentsvc.RunState]string{
	nativeagentsvc.RunStarted:  "start",
	nativeagentsvc.RunWaiting:  "wait_input",
	nativeagentsvc.RunFinished: "stop",
	nativeagentsvc.RunFailed:   "stop",
}

// RunChanged leaves out a subagent's runs: the desktop shows them in their
// parent's chat, and the parent's own run covers the wait.
func (n runNotifier) RunChanged(change nativeagentsvc.RunChange) {
	if change.ParentSessionID != "" {
		return
	}
	// The session id is the chat's tab id; its pane is named after it.
	notification := hook.StatusNotification(hook.RunStatus{
		Agent:       agentkind.Yishan,
		WorkspaceID: change.WorkspaceID,
		SessionKey:  change.WorkspaceID + ":" + change.SessionID + ":pane-" + change.SessionID,
		EventType:   runEventTypes[change.State],
		Failed:      change.State == nativeagentsvc.RunFailed,
	})
	if notification != nil {
		n.events.Publish(eventbus.Event{Topic: eventbus.TopicNotificationEvent, Payload: notification})
	}
}

// defaultModelOf reads the user's default model from the preferences, at
// each use, so a change applies to the next session.
func defaultModelOf(st stores) func() session.ModelRef {
	if st.Preferences == nil { // a nil store must not become a non-nil interface
		return nil
	}
	return func() session.ModelRef {
		model := defaultmodel.Load(context.Background(), st.Preferences)
		return session.ModelRef{Provider: model.Provider, ID: model.ModelID}
	}
}

func composeNativeAgent(
	ctx context.Context, cfg Config, stored *credentialstore.Credentials, hooks agentHooks,
) (*nativeagent.Agent, error) {
	backend, cipher, err := sealedCredentialBackend(ctx, cfg, stored)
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
	if err := nativeagent.InstallBuiltinSkills(cfg.AgentHome); err != nil {
		log.Warn().Err(err).Msg("Yishan agent: built-in skills are unavailable")
	}
	agent, err := nativeagent.New(ctx, nativeagent.Options{
		AgentDir:          cfg.AgentHome,
		SessionsRoot:      nativeagent.SessionsDir(cfg.AgentHome),
		Credentials:       credentials,
		AllowModelNetwork: cfg.AgentModelNetwork,
		DeviceID:          cfg.NodeID,
		Tools:             hooks.tools,
		DefaultModel:      hooks.defaultModel,
		SecretSealer:      cipher,
		BuiltinMCP:        hooks.builtinMCP,
		ProviderObserver:  hooks.providerObserver,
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

// The credential key is one per Yishan home: a keyring item under this
// service and account, or a key file in the agent home.
const (
	credentialKeyService = "Yishan Agent"
	credentialKeyAccount = "credential-key"
)

// keyringKeyHint tells a user whose keyring cannot give the key how to go on.
const keyringKeyHint = "the system keyring did not give the key (is it locked?); " +
	"to keep the key in a file instead, set YISHAN_CREDENTIAL_KEY=file and restart the daemon; " +
	"the saved provider credentials are then lost and the providers need signing in again"

// credentialKeyAccountFor names the keyring item of the key of an agent home.
// The default Yishan home keeps the name it had before homes could be
// replaced; another home adds its agent home's path, so two homes never share
// a key.
func credentialKeyAccountFor(isDefaultHome bool, agentHome string) string {
	if isDefaultHome {
		return credentialKeyAccount
	}
	return credentialKeyAccount + " " + agentHome
}

// sealedCredentialBackend encrypts the agent's stored credentials with the
// user's credential key, kept in the keyring or, without one, in a 0600 file
// in the agent home. It also returns the cipher, for the agent's other
// secrets.
func sealedCredentialBackend(
	ctx context.Context, cfg Config, raw *credentialstore.Credentials,
) (*credential.SealedBackend, *credential.Cipher, error) {
	stored, err := raw.LoadAll(ctx)
	if err != nil {
		return nil, nil, fmt.Errorf("read agent credentials: %w", err)
	}
	opts := credential.KeyOptions{
		Service:   credentialKeyService,
		Account:   credentialKeyAccountFor(config.IsDefaultHome(), cfg.AgentHome),
		FilePath:  filepath.Join(cfg.AgentHome, "credentials.key"),
		HasSealed: slices.ContainsFunc(slices.Collect(maps.Values(stored)), credential.IsSealed),
	}
	if cfg.AgentCredentialKeyring {
		opts.Keyring = credential.OSKeyring{}
	}
	key, source, err := credential.LoadKey(opts)
	if errors.Is(err, credential.ErrKeyMissing) {
		return nil, nil, fmt.Errorf("agent credential key: %w; %s", err, keyringKeyHint)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("agent credential key: %w", err)
	}
	log.Debug().Str("source", string(source)).Msg("Yishan agent: credential key loaded")
	cipher, err := credential.NewCipher(key)
	if err != nil {
		return nil, nil, err
	}
	return credential.NewSealedBackend(raw, cipher), cipher, nil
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

// agentHooks are the daemon services the agent calls back into.
type agentHooks struct {
	tools        nativeagent.Tools
	defaultModel func() session.ModelRef
	builtinMCP   mcpservers.Builtins
	// providerObserver observes model responses and stream events; the zero
	// value observes none.
	providerObserver providerobserver.Observer
}

// builtinMCP is Yishan's own MCP servers for the agent: computer use while it
// is on, and OCU's turn-ended after every run that used it.
func builtinMCP(computerUse *computeruse.Service) mcpservers.Builtins {
	return mcpservers.Builtins{
		Servers: func() map[string]json.RawMessage {
			return computerUse.MCPServers(context.Background())
		},
		RunSettled: map[string]func(context.Context){ocu.ServerName: computerUse.TurnEnded},
	}
}
