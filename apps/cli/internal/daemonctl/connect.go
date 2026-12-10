package daemonctl

import (
	"context"
	"errors"
	"fmt"
	"net"
	"strconv"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/platform/config"
)

// StartConfigFrom builds the detached daemon's start settings from the CLI
// config and the resolved log file.
func StartConfigFrom(cfg config.Config, logFile string, hasCustomLogFile bool) StartConfig {
	return StartConfig{
		Host:             cfg.Daemon.Host,
		Port:             cfg.Daemon.Port,
		RelayEnabled:     cfg.Daemon.RelayEnabled,
		RelayURL:         cfg.Daemon.RelayURL,
		ConfigPath:       cfg.ConfigPath,
		LogLevel:         cfg.LogLevel,
		LogFile:          logFile,
		HasCustomLogFile: hasCustomLogFile,
	}
}

// FindForStreaming is Find with a recovery hint, for commands that hold a
// connection open (MCP, workspace creation, tasks).
func FindForStreaming() (string, error) {
	wsURL, err := Find()
	if errors.Is(err, ErrNotRunning) {
		return "", fmt.Errorf("%w\n\nStart the daemon with: yishan daemon start", err)
	}
	return wsURL, err
}

// Dialer opens a persistent connection to the daemon at wsURL.
type Dialer func(ctx context.Context, wsURL string) (daemonclient.Conn, error)

// DialPersistent is the Dialer that opens a real daemon connection.
func DialPersistent(ctx context.Context, wsURL string) (daemonclient.Conn, error) {
	return daemonclient.NewPersistent(ctx, wsURL)
}

// Connect opens a connection to the daemon at wsURL with dial, naming the
// address when it fails.
func Connect(ctx context.Context, dial Dialer, wsURL string) (daemonclient.Conn, error) {
	conn, err := dial(ctx, wsURL)
	if err != nil {
		return nil, fmt.Errorf("connect to daemon at %s: %w", wsURL, err)
	}
	return conn, nil
}

// LocateOrStart returns the address of the running daemon process, starting
// one with start when none runs. It skips the health probe, so a busy daemon
// is used, never replaced.
func LocateOrStart(start func() (daemonruntime.State, error)) (string, error) {
	wsURL, err := Locate()
	if !errors.Is(err, ErrNotRunning) {
		return wsURL, err
	}
	state, err := start()
	if err != nil {
		return "", err
	}
	return "ws://" + net.JoinHostPort(state.Host, strconv.Itoa(state.Port)) + "/ws", nil
}

// LocateClient returns a one-shot client for the running daemon process. It
// skips the health probe so a busy daemon still serves the call.
func LocateClient() (*daemonclient.Client, error) {
	wsURL, err := Locate()
	if err != nil {
		return nil, err
	}
	return daemonclient.New(wsURL), nil
}
