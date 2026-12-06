package mcpclient

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"sort"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/resource"
)

// Scope says which file a server comes from.
type Scope string

const (
	ScopeUser    Scope = "user"
	ScopeProject Scope = "project"
	// ScopeBuiltin is a server Yishan provides itself, such as computer use;
	// it is in no file.
	ScopeBuiltin Scope = "builtin"
)

const (
	userFileName    = "mcp.json"
	projectFileName = ".mcp.json"
)

// UserFile is the user's configuration file in the agent home.
func UserFile(agentDir string) string { return filepath.Join(agentDir, userFileName) }

// Server is one configured server as a session in some directory sees it.
type Server struct {
	Name  string
	Scope Scope
	// File is the configuration file the server comes from.
	File string
	// Raw is the server's entry as the file has it.
	Raw json.RawMessage
	// Config is validated, its variables not yet expanded. It and
	// Fingerprint are zero values when Err is set.
	Config extension.McpServerConfig
	// Fingerprint identifies what the server runs or reaches; a project
	// server is approved for one fingerprint.
	Fingerprint string
	// Err is why the server's settings cannot be used.
	Err error
}

// Discovery is what a session in a directory is configured with.
type Discovery struct {
	// Servers are sorted by name. A project server replaces a user server of
	// the same name.
	Servers []Server
	// FileErrors are configuration files that exist but cannot be read.
	FileErrors []*FileError
}

// Discover reads the user's servers and the project's servers for a
// session working in cwd.
func Discover(agentDir, cwd string) Discovery {
	var d Discovery
	byName := map[string]Server{}
	d.read(UserFile(agentDir), ScopeUser, byName)
	if projectFile := FindProjectFile(cwd); projectFile != "" {
		d.read(projectFile, ScopeProject, byName)
	}
	for _, server := range byName {
		d.Servers = append(d.Servers, server)
	}
	sort.Slice(d.Servers, func(i, j int) bool { return d.Servers[i].Name < d.Servers[j].Name })
	return d
}

func (d *Discovery) read(path string, scope Scope, byName map[string]Server) {
	configs, err := readFile(path)
	if err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			d.FileErrors = append(d.FileErrors, &FileError{Path: path, Err: err})
		}
		return
	}
	for name, raw := range configs {
		byName[name] = parseServer(name, scope, path, raw)
	}
}

func parseServer(name string, scope Scope, path string, raw json.RawMessage) Server {
	server := Server{Name: name, Scope: scope, File: path, Raw: raw}
	server.Config, server.Err = parseConfig(name, scope, raw)
	if server.Err == nil {
		server.Fingerprint = fingerprint(raw)
	}
	return server
}

// document is a configuration file; each server is validated on its own, so
// one bad entry does not hide the others.
type document struct {
	MCPServers map[string]json.RawMessage `json:"mcpServers"`
}

func readFile(path string) (map[string]json.RawMessage, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var doc document
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, err
	}
	return doc.MCPServers, nil
}

// FindProjectFile returns the .mcp.json a session in cwd uses: the nearest
// one from cwd up to the root of its git repository. Outside a repository
// only cwd itself is searched. It returns "" when there is none.
func FindProjectFile(cwd string) string {
	if cwd == "" {
		return ""
	}
	start := filepath.Clean(cwd)
	inRepo := inRepository(start)
	for dir := start; ; dir = filepath.Dir(dir) {
		candidate := filepath.Join(dir, projectFileName)
		if info, err := os.Stat(candidate); err == nil && info.Mode().IsRegular() {
			return candidate
		}
		if !inRepo || resource.IsGitRoot(dir) || filepath.Dir(dir) == dir {
			return ""
		}
	}
}

func inRepository(start string) bool {
	for dir := start; ; dir = filepath.Dir(dir) {
		if resource.IsGitRoot(dir) {
			return true
		}
		if filepath.Dir(dir) == dir {
			return false
		}
	}
}

// AddBuiltins adds Yishan's own servers, name to settings, that no
// configuration file defines: a user's or project's server of the same name
// replaces the built-in one. An invalid built-in is listed with its error.
func (d *Discovery) AddBuiltins(builtins map[string]json.RawMessage) {
	if len(builtins) == 0 {
		return
	}
	defined := map[string]bool{}
	for _, server := range d.Servers {
		defined[server.Name] = true
	}
	for name, raw := range builtins {
		if !defined[name] {
			d.Servers = append(d.Servers, parseServer(name, ScopeBuiltin, "", raw))
		}
	}
	sort.Slice(d.Servers, func(i, j int) bool { return d.Servers[i].Name < d.Servers[j].Name })
}
