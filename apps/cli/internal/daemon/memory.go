package daemon

import (
	"path/filepath"

	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/summarize"

	"github.com/rs/zerolog/log"
)

// initMemoryService opens the memory service on <dataDir>/memory/memory.db. A
// failed init is non-fatal: memory features are disabled but the daemon keeps
// running.
func initMemoryService(dataDir string, summarizer summarize.SummarizerConfig, daemonWSEndpoint string) *memory.Service {
	dbPath := filepath.Join(dataDir, "memory", "memory.db")
	runner := agentrun.Runner{DaemonWSEndpoint: daemonWSEndpoint}
	memSvc, memErr := memory.NewService(dbPath, summarizer, runner.Run)
	if memErr != nil {
		log.Warn().Err(memErr).Msg("memory service initialization failed, memory features disabled")
		return nil
	}
	return memSvc
}
