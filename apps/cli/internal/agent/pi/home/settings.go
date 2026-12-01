package home

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// AgentSettings mirrors the subset of pi's agent settings.json the daemon
// needs for skill discovery and extension management. Package entries can be
// plain strings or objects ({source, filter}); only string sources are
// enumerated. Extensions are local .ts/dir paths listed read-only.
type AgentSettings struct {
	Packages   []json.RawMessage `json:"packages"`
	Skills     []string          `json:"skills"`
	Extensions []string          `json:"extensions"`
}

func LoadAgentSettings() (*AgentSettings, error) {
	agentDir, err := ManagedPiAgentDir()
	if err != nil {
		return nil, err
	}
	content, err := os.ReadFile(filepath.Join(agentDir, "settings.json"))
	if os.IsNotExist(err) {
		return &AgentSettings{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read agent settings: %w", err)
	}
	var settings AgentSettings
	if err := json.Unmarshal(content, &settings); err != nil {
		return nil, fmt.Errorf("decode agent settings: %w", err)
	}
	return &settings, nil
}
