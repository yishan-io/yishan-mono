package daemon

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory/summarize"
	"yishan/apps/cli/internal/terminal"
)

func TestBootstrapPropagatesDaemonEndpoint(t *testing.T) {
	database := openTestDB(t)
	endpoint := "ws://127.0.0.1:4312/ws"
	application, err := Bootstrap(Config{
		NodeID: "node-1", Database: database, EnvDir: t.TempDir(), DataDir: t.TempDir(),
		MemorySummarizer: summarize.SummarizerConfig{}, DaemonWSEndpoint: endpoint,
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	defer application.Close()

	if application.agentSvc == nil || application.agentSvc.DaemonWSEndpoint() != endpoint {
		t.Fatal("expected endpoint propagated to Pi service")
	}
	t.Run("terminal child", func(t *testing.T) {
		assertTerminalChildEndpoint(t, application.terminals, endpoint)
	})
}

func assertTerminalChildEndpoint(t *testing.T, manager *terminal.Manager, endpoint string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	dir := t.TempDir()
	marker := filepath.Join(dir, "endpoint")
	cmd := fmt.Sprintf("printf '%%s' \"$YISHAN_DAEMON_WS_URL\" > %q && mv %q %q", marker+".tmp", marker+".tmp", marker)
	start, err := manager.Start(context.Background(), dir, terminal.StartRequest{
		Command: "sh", Args: []string{"-c", cmd}, Env: []string{"YISHAN_DAEMON_WS_URL=request"},
	})
	if err != nil {
		t.Fatalf("Start: %v", err)
	}
	t.Cleanup(func() { _, _ = manager.Stop(terminal.StopRequest{SessionID: start.SessionID}) })
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if content, err := os.ReadFile(marker); err == nil {
			if string(content) != endpoint {
				t.Fatalf("terminal endpoint = %q, want %q", content, endpoint)
			}
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("timed out waiting for terminal endpoint")
}
