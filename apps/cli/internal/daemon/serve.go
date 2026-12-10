package daemon

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	"yishan/apps/cli/internal/daemon/app"

	agentenv "yishan/apps/cli/internal/agent/env"
	hook "yishan/apps/cli/internal/agent/hook"
	agentsetup "yishan/apps/cli/internal/agent/setup"
	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/platform/config"

	"github.com/rs/zerolog/log"
)

func saveDaemonState(cfg RunConfig, dr *daemonRuntime) error {
	if err := daemonruntime.SaveState(dr.statePath, daemonruntime.State{
		PID:       os.Getpid(),
		Host:      cfg.Host,
		Port:      dr.actualPort,
		StartedAt: time.Now().UTC(),
	}); err != nil {
		return fmt.Errorf("save daemon state: %w", err)
	}
	_ = os.Setenv(agentenv.HookIngressURLKey, "http://"+dr.actualAddr+hook.IngestPath)
	exportYishanHome()
	exportCLIPath()
	agentsetup.EnsureManagedAgentRuntime()
	return nil
}

// exportYishanHome gives the daemon's children (terminals, hooks, agents) the
// daemon's Yishan home, so the CLI they run talks to this daemon. A daemon of
// the default home leaves YISHAN_HOME unset, as it found it; another home
// passes its absolute, cleaned path on.
func exportYishanHome() {
	if os.Getenv(config.HomeEnvKey) == "" {
		return
	}
	if yishanHome, err := config.HomeDir(); err == nil {
		_ = os.Setenv(config.HomeEnvKey, yishanHome)
	}
}

// exportCLIPath gives the daemon's children the daemon's own binary as the
// yishan CLI: a dev daemon's terminals then run the dev build, whatever
// yishan is on PATH.
func exportCLIPath() {
	executable, err := os.Executable()
	if err != nil {
		log.Warn().Err(err).Msg("find the daemon binary for " + agentenv.CLIPathKey)
		return
	}
	_ = os.Setenv(agentenv.CLIPathKey, executable)
}

func startServing(cfg RunConfig, dr *daemonRuntime) (*shutdownContext, error) {
	if err := saveDaemonState(cfg, dr); err != nil {
		return nil, err
	}

	serverErr := make(chan error, 1)
	go func() { serverErr <- dr.server.Serve(dr.listener) }()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	// Ignore SIGHUP. opencode (Bun) calls setsid() when starting its TUI
	// inside a PTY session managed by the daemon. On macOS, this causes the
	// kernel to deliver SIGHUP to the process holding the PTY master fd (the
	// daemon). The default Go runtime action for an unhandled SIGHUP is to
	// terminate the process immediately, so we explicitly suppress it here.
	signal.Ignore(syscall.SIGHUP)

	shutdownCtx, cancelShutdown := context.WithCancel(context.Background())

	if cfg.RelayEnabled && cfg.RelayURL != "" {
		go dr.application.Relay().Run(shutdownCtx)
	}

	go handleShutdownSignal(stop, cancelShutdown, dr.application, dr.server)

	startLog := log.Info()
	if os.Getenv(daemonruntime.DetachedEnvKey) == "1" {
		startLog = log.Debug()
	}
	startLog.Str("address", dr.actualAddr).Msg("daemon server started")

	return &shutdownContext{ctx: shutdownCtx, cancel: cancelShutdown, stop: stop, serverErr: serverErr}, nil
}

func handleShutdownSignal(
	stop chan os.Signal,
	cancelShutdown context.CancelFunc,
	application *app.App,
	server *http.Server,
) {
	<-stop
	cancelShutdown()
	application.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil {
		log.Error().Err(err).Msg("failed to shutdown daemon server")
	}
}

func (sc *shutdownContext) waitForShutdown() error {
	<-sc.ctx.Done()

	if err := <-sc.serverErr; err != nil && err != http.ErrServerClosed {
		return fmt.Errorf("daemon server failed: %w", err)
	}
	log.Debug().Msg("daemon server stopped")
	return nil
}
