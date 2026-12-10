package daemonctl

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/platform/config"
)

func TestLocateOrStartStartsWhenNoDaemonRuns(t *testing.T) {
	useTestHome(t)
	started := false
	got, err := LocateOrStart(func() (daemonruntime.State, error) {
		started = true
		return daemonruntime.State{Host: "127.0.0.1", Port: 4321}, nil
	})
	if err != nil || !started || got != "ws://127.0.0.1:4321/ws" {
		t.Fatalf("LocateOrStart = %q, %v (started %v)", got, err, started)
	}
}

func TestLocateOrStartUsesRunningDaemon(t *testing.T) {
	statePath := useTestHome(t)
	state := daemonruntime.State{PID: os.Getpid(), Host: "127.0.0.1", Port: 1}
	if err := daemonruntime.SaveState(statePath, state); err != nil {
		t.Fatal(err)
	}
	got, err := LocateOrStart(func() (daemonruntime.State, error) {
		t.Fatal("must not start a second daemon")
		return daemonruntime.State{}, nil
	})
	if err != nil || got != "ws://127.0.0.1:1/ws" {
		t.Fatalf("LocateOrStart = %q, %v", got, err)
	}
}

func TestLocateOrStartReturnsStartError(t *testing.T) {
	useTestHome(t)
	startErr := errors.New("boom")
	if _, err := LocateOrStart(func() (daemonruntime.State, error) {
		return daemonruntime.State{}, startErr
	}); !errors.Is(err, startErr) {
		t.Fatalf("err = %v", err)
	}
}

func TestFindForStreamingAddsStartHint(t *testing.T) {
	useTestHome(t)
	_, err := FindForStreaming()
	if !errors.Is(err, ErrNotRunning) || !strings.HasSuffix(err.Error(), "Start the daemon with: yishan daemon start") {
		t.Fatalf("err = %v", err)
	}
}

func TestConnectNamesAddressOnFailure(t *testing.T) {
	dialErr := errors.New("refused")
	dial := func(context.Context, string) (daemonclient.Conn, error) { return nil, dialErr }
	_, err := Connect(context.Background(), dial, "ws://127.0.0.1:9/ws")
	if !errors.Is(err, dialErr) || err.Error() != "connect to daemon at ws://127.0.0.1:9/ws: refused" {
		t.Fatalf("err = %v", err)
	}
}

func TestStartConfigFrom(t *testing.T) {
	var cfg config.Config
	cfg.Daemon.Host, cfg.Daemon.Port = "127.0.0.1", 7
	cfg.Daemon.RelayEnabled, cfg.Daemon.RelayURL = true, "https://relay"
	cfg.ConfigPath, cfg.LogLevel = "/cfg.yaml", "debug"
	got := StartConfigFrom(cfg, "/log", true)
	want := StartConfig{
		Host: "127.0.0.1", Port: 7, RelayEnabled: true, RelayURL: "https://relay",
		ConfigPath: "/cfg.yaml", LogLevel: "debug", LogFile: "/log", HasCustomLogFile: true,
	}
	if got != want {
		t.Fatalf("StartConfigFrom = %+v, want %+v", got, want)
	}
}
