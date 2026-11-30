package daemon

import (
	"path/filepath"

	"yishan/apps/cli/internal/memory"
	nodesystem "yishan/apps/cli/internal/node/system"

	"github.com/rs/zerolog/log"
)

// initMemoryService opens the memory service on <dataDir>/memory/memory.db. A
// failed init is non-fatal: memory features are disabled but the daemon keeps
// running.
func initMemoryService(dataDir string, summarizer memory.SummarizerConfig, daemonWSEndpoint string) *memory.Service {
	dbPath := filepath.Join(dataDir, "memory", "memory.db")
	memSvc, memErr := memory.NewService(dbPath, summarizer, nodesystem.BuildRunAgentFunc(daemonWSEndpoint))
	if memErr != nil {
		log.Warn().Err(memErr).Msg("memory service initialization failed, memory features disabled")
		return nil
	}
	return memSvc
}
