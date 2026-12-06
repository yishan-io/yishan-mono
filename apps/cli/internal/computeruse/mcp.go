package computeruse

import (
	"context"
	"encoding/json"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/computeruse/ocu"
)

// serverConfig is the built-in server's entry in the mcp.json shape.
type serverConfig struct {
	Command     string   `json:"command"`
	Args        []string `json:"args"`
	Description string   `json:"description"`
}

// MCPServers lists the built-in MCP server for the Yishan agent: OCU's
// native binary serving `mcp`, while computer use is on and installed.
func (s *Service) MCPServers(ctx context.Context) map[string]json.RawMessage {
	if s == nil {
		return nil
	}
	stored, err := s.loadSetting(ctx)
	if err != nil {
		log.Warn().Err(err).Msg("computer use left out of the agent's MCP servers")
		return nil
	}
	install, ok := s.deps.Installer.Installed()
	if !stored.Enabled || !ok {
		return nil
	}
	raw, err := json.Marshal(serverConfig{
		Command: install.Binary, Args: []string{"mcp"}, Description: "Computer use: operate desktop apps",
	})
	if err != nil {
		log.Warn().Err(err).Msg("computer use left out of the agent's MCP servers")
		return nil
	}
	return map[string]json.RawMessage{ocu.ServerName: raw}
}

// TurnEnded follows a Yishan agent run that used open-computer-use, ours or
// one the user configured: it tells OCU the turn ended so it hides its
// cursor. Without our release installed there is no binary to run.
func (s *Service) TurnEnded(ctx context.Context) {
	if s == nil {
		return
	}
	install, ok := s.deps.Installer.Installed()
	if !ok {
		return
	}
	if err := install.TurnEnded(ctx); err != nil {
		log.Warn().Err(err).Msg("computer use: turn-ended failed")
	}
}
