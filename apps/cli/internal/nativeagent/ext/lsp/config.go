package lsp

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// defaultTimeout is the request timeout when the config sets none.
const defaultTimeout = 20 * time.Second

// runtimeConfig is the effective configuration: runnable servers and the
// request timeout.
type runtimeConfig struct {
	servers []resolvedServer
	timeout time.Duration
}

// loadRuntime reads the user's lsp.json from agentDir and merges it over the
// built-in catalog. The project's own files are never read: a repository's
// config would be able to run arbitrary commands.
func loadRuntime(agentDir string) (runtimeConfig, error) {
	config := loadedConfig{}
	data, err := os.ReadFile(filepath.Join(agentDir, "lsp.json"))
	switch {
	case err == nil:
		config, err = normalizeConfig(data, userConfigLabel)
		if err != nil {
			return runtimeConfig{}, err
		}
	case !errors.Is(err, os.ErrNotExist):
		return runtimeConfig{}, fmt.Errorf("read %s: %w", userConfigLabel, err)
	}
	specs := mergeWithDefaults(config.servers)
	runtime := runtimeConfig{timeout: defaultTimeout}
	if config.timeout > 0 {
		runtime.timeout = config.timeout
	}
	for _, spec := range specs {
		runtime.servers = append(runtime.servers, bindServer(spec))
	}
	return runtime, nil
}

// loadedConfig is a parsed lsp.json.
type loadedConfig struct {
	timeout time.Duration
	servers []serverSpec
}

// mergeWithDefaults merges configured servers over the catalog by name: a
// server named like a catalog default replaces it, new names are added, and
// unmentioned defaults stay. A replaced or added server counts as explicitly
// configured, so a missing command is an error instead of being skipped.
func mergeWithDefaults(configured []serverSpec) []serverSpec {
	custom := map[string]serverSpec{}
	for _, spec := range configured {
		custom[spec.name] = spec
	}
	var merged []serverSpec
	seen := map[string]bool{}
	for _, spec := range defaultServers() {
		seen[spec.name] = true
		if replacement, ok := custom[spec.name]; ok {
			spec = replacement
		}
		merged = append(merged, spec)
	}
	for _, spec := range configured {
		if !seen[spec.name] {
			seen[spec.name] = true
			merged = append(merged, spec)
		}
	}
	return merged
}

// normalizeConfig parses a config file, accepting the wrapper shape
// ({"timeout", "servers"}) or a bare server map.
func normalizeConfig(data []byte, label string) (loadedConfig, error) {
	var fields map[string]json.RawMessage
	if trimmed := bytes.TrimSpace(data); len(trimmed) == 0 || trimmed[0] != '{' {
		return loadedConfig{}, modelError("%s must be a JSON object.", label)
	}
	if err := json.Unmarshal(data, &fields); err != nil {
		return loadedConfig{}, fmt.Errorf("parse %s: %w", label, err)
	}
	if servers, ok := fields["servers"]; ok {
		return normalizeWrapper(fields, servers, label)
	}
	if _, ok := fields["timeout"]; ok {
		return loadedConfig{}, modelError("%s.timeout requires the wrapper shape with a servers object.", label)
	}
	if isServerEntry(fields) {
		return loadedConfig{}, modelError("%s looks like a single server entry. Use the wrapper shape "+
			`{ "servers": { "<name>": { "command": [...], "extensions": [...] } } }.`, label)
	}
	servers, err := normalizeServerMap(data, label)
	return loadedConfig{servers: servers}, err
}

func normalizeWrapper(fields map[string]json.RawMessage, servers json.RawMessage, label string) (loadedConfig, error) {
	if trimmed := bytes.TrimSpace(servers); len(trimmed) == 0 || trimmed[0] != '{' {
		return loadedConfig{}, modelError("%s.servers must be an object mapping server names to config.", label)
	}
	var config loadedConfig
	if raw, ok := fields["timeout"]; ok {
		timeout, err := positiveDuration(raw, label+".timeout")
		if err != nil {
			return loadedConfig{}, err
		}
		config.timeout = timeout
	}
	var err error
	config.servers, err = normalizeServerMap(servers, label+".servers")
	return config, err
}

// isServerEntry reports whether an object looks like one server entry rather
// than a map of server names.
func isServerEntry(fields map[string]json.RawMessage) bool {
	for _, key := range []string{"command", "extensions"} {
		if raw, ok := fields[key]; ok && bytes.HasPrefix(bytes.TrimSpace(raw), []byte("[")) {
			return true
		}
	}
	return false
}

// normalizeServerMap parses a name-to-server object, keeping the file's order.
func normalizeServerMap(data []byte, label string) ([]serverSpec, error) {
	names, err := objectKeys(data)
	if err != nil {
		return nil, fmt.Errorf("parse %s: %w", label, err)
	}
	var entries map[string]json.RawMessage
	if err := json.Unmarshal(data, &entries); err != nil {
		return nil, fmt.Errorf("parse %s: %w", label, err)
	}
	var specs []serverSpec
	for _, name := range names {
		spec, err := normalizeServer(name, entries[name], label+"."+name)
		if err != nil {
			return nil, err
		}
		specs = append(specs, spec)
	}
	return specs, nil
}

// objectKeys lists the top-level keys of a JSON object in file order, each once.
func objectKeys(data []byte) ([]string, error) {
	decoder := json.NewDecoder(bytes.NewReader(data))
	if _, err := decoder.Token(); err != nil {
		return nil, err
	}
	var keys []string
	seen := map[string]bool{}
	for decoder.More() {
		token, err := decoder.Token()
		if err != nil {
			return nil, err
		}
		key, _ := token.(string)
		if !seen[key] {
			seen[key] = true
			keys = append(keys, key)
		}
		var skipped json.RawMessage
		if err := decoder.Decode(&skipped); err != nil {
			return nil, err
		}
	}
	return keys, nil
}

func isJSONObject(raw json.RawMessage) bool {
	trimmed := bytes.TrimSpace(raw)
	return len(trimmed) > 0 && trimmed[0] == '{'
}

// positiveDuration reads a positive number of milliseconds.
func positiveDuration(raw json.RawMessage, label string) (time.Duration, error) {
	var value float64
	if err := json.Unmarshal(raw, &value); err != nil || value <= 0 {
		return 0, modelError("%s must be a positive number.", label)
	}
	return time.Duration(value * float64(time.Millisecond)), nil
}
