package daemon

import (
	"yishan/apps/cli/internal/agent/hook"
	pihome "yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/clitools"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/relay"
)

// transport holds the daemon entry points: the RPC router and server, the
// relay client, and the agent hook HTTP ingress.
type transport struct {
	Router *rpc.Router
	Server *rpc.Server
	Relay  *relay.Client
	Hook   *hook.Ingress
}

func newTransport(cfg Config, st stores, in infra, s state, svc *services) transport {
	router := newRouter(cfg, st, in, svc)
	server := rpc.NewServer(appHandler{router: router, agent: svc.Agents})
	server.BinaryFrameHandler = svc.Terminals
	var tokens relay.TokenSource
	if cfg.Session != nil {
		tokens = cfg.Session
	}
	var hookMemory hook.MemorySummarizer
	if svc.Memory != nil {
		hookMemory = svc.Memory
	}
	return transport{
		Router: router,
		Server: server,
		Relay: relay.NewClient(relay.ClientConfig{
			Session: tokens, NodeID: cfg.NodeID, URL: cfg.RelayURL, StaticToken: cfg.RelayToken, Server: server,
		}),
		Hook: hook.NewIngress(hook.IngressDeps{
			Events: in.Events, TokenUsage: svc.TokenUsage, Memory: hookMemory,
			Registry: s.Registry, Usage: svc.AgentUsage, Terminals: in.Terminals,
		}),
	}
}

// newRouter registers every RPC namespace. Keep it in the order of MethodTable.
func newRouter(cfg Config, st stores, in infra, svc *services) *rpc.Router {
	router := rpc.NewRouter()
	svc.Workspaces.Register(router)
	registerHostRPC(router, in.Events)
	svc.Models.Register(router)
	clitools.Register(router)
	svc.Memory.RegisterConfigRPC(router, st.Preferences)
	svc.Preferences.Register(router)
	cfg.Session.Register(router)
	svc.Terminals.Register(router)
	svc.Projects.Register(router)
	svc.LocalTasks.Register(router)
	svc.Analytics.Register(router)
	svc.Jobs.Register(router)
	svc.Agents.Register(router)
	svc.PiAuth.RegisterProviderRPC(router)
	pihome.RegisterSkillRPC(router, nil)
	pihome.RegisterCustomizeRPC(router)
	return router
}
