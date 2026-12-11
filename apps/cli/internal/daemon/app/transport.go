package app

import (
	"context"

	"yishan/apps/cli/internal/agent/hook"
	githubsource "yishan/apps/cli/internal/automation/sources/github"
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
	// GitHubCatchUp asks for missed GitHub deliveries when the relay connects.
	GitHubCatchUp *githubsource.CatchUp
}

func newTransport(cfg Config, st stores, in infra, svc *services) transport {
	router := rpc.NewRouter()
	server := rpc.NewServer(appHandler{router: router})
	server.BinaryFrameHandler = svc.Terminals
	var catchUp *githubsource.CatchUp // set below; the relay client connects later
	settings := relaySettings{store: st.Preferences}
	relayClient := relay.NewClient(relay.ClientConfig{
		Session: relayTokens(cfg), NodeID: cfg.NodeID, Enabled: cfg.RelayEnabled, URL: cfg.RelayURL,
		StaticToken: cfg.RelayToken, Server: server,
		Settings: settings, RemoteAccess: settings.loadRemoteAccess(context.Background()),
		OnEvent:     receiveHookEvents(svc.Webhooks, svc.GitHub),
		OnConnected: func(context.Context) { catchUp.Wake() },
	})
	catchUp = githubsource.NewCatchUp(svc.GitHub, func() bool { return relayClient.Status().Snapshot().Connected })
	registerMethods(router, svc, cfg.Session, in.Events, relayClient)
	return transport{
		Router:        router,
		Server:        server,
		Relay:         relayClient,
		GitHubCatchUp: catchUp,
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
