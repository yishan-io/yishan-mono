package sandbox

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"yishan/apps/cli/internal/preferences"
)

// The desktop app's preference. Only the desktop's settings pages write it:
// no yishan command and no MCP tool does.
const (
	preferenceScope = "user"
	preferenceKey   = "agent.sandbox"
)

// settings is the stored value. Writes and network are separate parts; only
// writes are implemented, so a stored network part is ignored.
type settings struct {
	Write    writeSettings              `json:"write"`
	Projects map[string]projectSettings `json:"projects"`
}

type projectSettings struct {
	Write writeSettings `json:"write"`
}

// writeSettings is one level's choice. An empty mode is off globally, and
// the global mode for a project.
type writeSettings struct {
	Mode    Mode     `json:"mode"`
	Folders []string `json:"folders"`
}

// policy is what applies to one start of an agent.
type policy struct {
	write   writePolicy
	network Mode // always ModeOff until network limits exist
}

type writePolicy struct {
	mode    Mode
	folders []string // the user's folders, absolute
}

// loadPolicy reads the policy of a project. It fails on a setting it cannot
// read instead of running the agent with fewer limits than the user chose.
func loadPolicy(ctx context.Context, store preferences.Store, projectID string) (policy, error) {
	off := policy{write: writePolicy{mode: ModeOff}, network: ModeOff}
	if store == nil {
		return off, nil
	}
	pref, err := store.Get(ctx, preferenceScope, preferenceKey)
	if err != nil {
		return policy{}, fmt.Errorf("read the sandbox settings: %w", err)
	}
	if !pref.Found {
		return off, nil
	}
	var stored settings
	if err := json.Unmarshal(pref.Value, &stored); err != nil {
		return policy{}, fmt.Errorf("decode the sandbox settings: %w", err)
	}
	return stored.policyFor(projectID)
}

// policyFor merges the global settings with a project's: the project's mode
// wins, and the folders of both levels are allowed.
func (s settings) policyFor(projectID string) (policy, error) {
	mode := s.Write.Mode
	project := s.Projects[projectID].Write
	if project.Mode != "" {
		mode = project.Mode
	}
	if mode == "" {
		mode = ModeOff
	}
	if !slices.Contains([]Mode{ModeOff, ModeRecord, ModeEnforce}, mode) {
		return policy{}, fmt.Errorf("unknown sandbox mode %q", mode)
	}
	merged := policy{write: writePolicy{mode: mode}, network: ModeOff}
	for _, folder := range slices.Concat(s.Write.Folders, project.Folders) {
		absolute, err := expandHome(folder)
		if err != nil {
			return policy{}, err
		}
		if !slices.Contains(merged.write.folders, absolute) {
			merged.write.folders = append(merged.write.folders, absolute)
		}
	}
	return merged, nil
}

func expandHome(folder string) (string, error) {
	if folder == "~" || strings.HasPrefix(folder, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", fmt.Errorf("find the home folder: %w", err)
		}
		folder = filepath.Join(home, strings.TrimPrefix(folder, "~"))
	}
	if !filepath.IsAbs(folder) {
		return "", fmt.Errorf("the allowed folder %q is not an absolute path", folder)
	}
	return filepath.Clean(folder), nil
}
