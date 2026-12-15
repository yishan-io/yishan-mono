package sandbox

import (
	"cmp"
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

// settings is the stored value: the choices for all projects, and the ones of
// single projects. Writes and the network are separate.
type settings struct {
	limitSettings
	Projects map[string]limitSettings `json:"projects"`
}

// limitSettings is one level's choice. An empty mode is off globally, and the
// global mode for a project.
type limitSettings struct {
	Write   writeSettings   `json:"write"`
	Network networkSettings `json:"network"`
}

type writeSettings struct {
	Mode    Mode     `json:"mode"`
	Folders []string `json:"folders"`
}

type networkSettings struct {
	Mode    Mode     `json:"mode"`
	Domains []string `json:"domains"`
}

// policy is what applies to one start of an agent.
type policy struct {
	write   writePolicy
	network networkPolicy
}

type writePolicy struct {
	mode    Mode
	folders []string // the user's folders, absolute
}

type networkPolicy struct {
	mode    Mode
	domains []string // the user's domains, normalized
}

// loadPolicy reads the policy of a project. It fails on a setting it cannot
// read instead of running the agent with fewer limits than the user chose.
func loadPolicy(ctx context.Context, store preferences.Store, projectID string) (policy, error) {
	off := policy{write: writePolicy{mode: ModeOff}, network: networkPolicy{mode: ModeOff}}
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

// policyFor merges the global settings with a project's: the project's modes
// win, and the folders and domains of both levels are allowed.
func (s settings) policyFor(projectID string) (policy, error) {
	project := s.Projects[projectID]
	var merged policy
	var err error
	if merged.write.mode, err = mergeModes(s.Write.Mode, project.Write.Mode); err != nil {
		return policy{}, err
	}
	if merged.network.mode, err = mergeModes(s.Network.Mode, project.Network.Mode); err != nil {
		return policy{}, err
	}
	for _, folder := range slices.Concat(s.Write.Folders, project.Write.Folders) {
		absolute, err := expandHome(folder)
		if err != nil {
			return policy{}, err
		}
		if !slices.Contains(merged.write.folders, absolute) {
			merged.write.folders = append(merged.write.folders, absolute)
		}
	}
	merged.network.domains, err = normalizeRules(slices.Concat(s.Network.Domains, project.Network.Domains))
	if err != nil {
		return policy{}, err
	}
	return merged, nil
}

// startKey is what a process keeps from its start: the rules macOS applies.
// The allowed domains are not part of it, as the proxy reads them anew.
func (p policy) startKey() string {
	folders := slices.Sorted(slices.Values(p.write.folders))
	return strings.Join(append([]string{string(p.write.mode), string(p.network.mode)}, folders...), "\x00")
}

func mergeModes(global, project Mode) (Mode, error) {
	mode := cmp.Or(project, global, ModeOff)
	if !slices.Contains([]Mode{ModeOff, ModeRecord, ModeEnforce}, mode) {
		return "", fmt.Errorf("unknown sandbox mode %q", mode)
	}
	return mode, nil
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
