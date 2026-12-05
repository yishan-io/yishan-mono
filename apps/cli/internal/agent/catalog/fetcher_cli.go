package catalog

import (
	"os/exec"
	"sort"
	"strings"
)

type cursorFetcher struct{}

func (f cursorFetcher) Fetch() ([]ModelInfo, error) {
	cursorPath, err := resolveCLIBinary("cursor", enrichedCLIEnv())
	if err != nil {
		return nil, err
	}
	cmd := exec.Command(cursorPath, "--list-models")
	isolateCmd(cmd)
	output, err := cmd.Output()
	if err != nil {
		return nil, err
	}
	return parseCursorModels(string(output)), nil
}

func parseCursorModels(raw string) []ModelInfo {
	lines := strings.Split(raw, "\n")
	models := make([]ModelInfo, 0)
	seen := make(map[string]struct{})
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		idx := strings.Index(trimmed, " - ")
		if idx <= 0 {
			continue
		}
		id := strings.TrimSpace(trimmed[:idx])
		if !isAgentIdentifier(id) {
			continue
		}
		if _, exists := seen[id]; exists {
			continue
		}
		seen[id] = struct{}{}
		label := strings.TrimSpace(trimmed[idx+3:])
		if paren := strings.Index(label, "("); paren > 0 {
			label = strings.TrimSpace(label[:paren])
		}
		if label == "" {
			label = id
		}
		models = append(models, ModelInfo{ID: id, Name: label})
	}
	sort.Slice(models, func(i, j int) bool { return models[i].ID < models[j].ID })
	return models
}

func isAgentIdentifier(s string) bool {
	if s == "" {
		return false
	}
	first := s[0]
	if !((first >= 'a' && first <= 'z') || (first >= 'A' && first <= 'Z')) {
		return false
	}
	for _, r := range s {
		switch {
		case r >= 'a' && r <= 'z':
		case r >= 'A' && r <= 'Z':
		case r >= '0' && r <= '9':
		case r == '-' || r == '_' || r == '.' || r == '/':
		default:
			return false
		}
	}
	return true
}
