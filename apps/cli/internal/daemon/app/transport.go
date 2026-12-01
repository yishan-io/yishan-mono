package app

import (
	"yishan/apps/cli/internal/agent/hook"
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

func newTransport(cfg Config, in infra, s state, svc *services) transport {
	router := rpc.NewRouter()
	registerMethods(router, svc, cfg.Session, in.Events)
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
