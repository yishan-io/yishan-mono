package daemon

import (
	"testing"

	"yishan/apps/cli/internal/platform/config"
)

func TestStopDaemon_SucceedsWhenDaemonNotRunning(t *testing.T) {
	t.Setenv(config.HomeEnvKey, t.TempDir())

	if err := stopDaemon(nil, nil); err != nil {
		t.Fatalf("stopDaemon returned error for missing daemon: %v", err)
	}
}
