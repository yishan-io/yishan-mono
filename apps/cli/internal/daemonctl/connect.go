package daemonctl

import (
	"errors"
	"fmt"
	"net"
	"strconv"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
)

// FindForStreaming is Find with a recovery hint, for commands that hold a
// connection open (MCP, workspace creation, tasks).
func FindForStreaming() (string, error) {
	wsURL, err := Find()
	if errors.Is(err, ErrNotRunning) {
		return "", fmt.Errorf("%w\n\nStart the daemon with: yishan daemon start", err)
	}
	return wsURL, err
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
