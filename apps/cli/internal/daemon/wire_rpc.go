package daemon

import (
	piauth "yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/analytics"
	analyticsstore "yishan/apps/cli/internal/analytics/store"
	"yishan/apps/cli/internal/clitools"
	"yishan/apps/cli/internal/preferences"
	preferencestore "yishan/apps/cli/internal/preferences/store"
	nodeproject "yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/terminal"
)

func (a *App) wireRPC(cfg Config, projects *nodeproject.Service, terminals *terminal.Service, piAuth *piauth.Store) {
	analyticsSvc := analytics.NewService(analytics.Deps{Store: analyticsstore.NewAnalyticsStore(cfg.Database)})
	a.router = rpc.NewRouter()
	a.workspaceSvc.Register(a.router)
	registerHostRPC(a.router, a.events)
	a.modelList.Register(a.router)
	clitools.Register(a.router)
	a.memory.RegisterConfigRPC(a.router, cfg.SettingsPath)
	a.contextStore.Register(a.router)
	preferences.NewService(preferences.Deps{Store: preferencestore.NewPreferenceStore(cfg.Database)}).
		Register(a.router)
	cfg.Session.Register(a.router)
	terminals.Register(a.router)
	projects.Register(a.router)
	a.localTaskSvc.Register(a.router)
	analyticsSvc.Register(a.router)
	a.agentSvc.Register(a.router)
	piAuth.RegisterProviderRPC(a.router)
	piauth.RegisterCustomizeRPC(a.router)
	piauth.RegisterSkillRPC(a.router, a.activeSkillWorkspacePath)
	a.rpcServer = rpc.NewServer(appHandler{router: a.router, agent: a.agentSvc})
	a.rpcServer.BinaryFrameHandler = terminals

	var tokens relay.TokenSource
	if cfg.Session != nil {
		tokens = cfg.Session
	}
	a.relay = relay.NewClient(relay.ClientConfig{
		Session: tokens, NodeID: cfg.NodeID, URL: cfg.RelayURL, StaticToken: cfg.RelayToken, Server: a.rpcServer,
	})
}

func (a *App) activeSkillWorkspacePath() string {
	id := a.contextStore.GetState().ActiveWorkspaceID
	if id == "" {
		return ""
	}
	ws, err := a.workspaceSvc.GetWorkspace(id)
	if err != nil {
		return ""
	}
	return ws.Path
}
