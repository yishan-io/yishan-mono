package daemon

import (
	"testing"

	"yishan/apps/cli/internal/platform/config"
)

func TestRunConfigFrom(t *testing.T) {
	var cfg config.Config
	cfg.Daemon.Host, cfg.Daemon.Port = "127.0.0.1", 9
	cfg.Daemon.RelayEnabled, cfg.Daemon.RelayURL, cfg.Daemon.RelayToken = true, "https://relay", "jwt"
	got := RunConfigFrom(cfg, "/log")
	want := RunConfig{
		Host: "127.0.0.1", Port: 9, RelayEnabled: true, RelayURL: "https://relay", RelayToken: "jwt",
		LogFilePath: "/log",
	}
	if got != want {
		t.Fatalf("RunConfigFrom = %+v, want %+v", got, want)
	}
}
