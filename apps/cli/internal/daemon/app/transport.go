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
	var relayClient *relay.Client // created below, with the server the router feeds
	registerMethods(router, svc, cfg.Session, in.Events, func() relay.ConnectionStatus {
		return relayClient.Status().Snapshot()
	})
	server := rpc.NewServer(appHandler{router: router})
	server.BinaryFrameHandler = svc.Terminals
	var tokens relay.TokenSource
	if cfg.Session != nil {
		tokens = cfg.Session
	}
	relayClient = relay.NewClient(relay.ClientConfig{
		Session: tokens, NodeID: cfg.NodeID, URL: cfg.RelayURL, StaticToken: cfg.RelayToken, Server: server,
	})
	return transport{
		Router: router,
		Server: server,
		Relay:  relayClient,
		Hook: hook.NewIngress(hook.IngressDeps{
			Events: in.Events, TokenUsage: svc.TokenUsage, Terminals: in.Terminals,
			PullRequests: ingressPullRequests(svc),
		}),
	}
}

// ingressPullRequests is the workspace service the hook ingress registers
// detected pull requests with, or nil without one (a nil service must not
// become a non-nil interface).
func ingressPullRequests(svc *services) hook.PullRequestWatcher {
	if svc.Workspaces == nil {
		return nil
	}
	return svc.Workspaces
}
