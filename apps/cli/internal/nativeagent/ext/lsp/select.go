package lsp

import (
	"encoding/json"
	"errors"
	"path/filepath"
	"slices"
	"sort"
	"strings"
)

// supportedServersMessage is shown when no server matches a request.
const supportedServersMessage = "Supported LSP servers are defined by the built-in catalog and " +
	userConfigLabel + ", and selected by file extension."

// route is one server chosen for a request, with the files it will check.
type route struct {
	server resolvedServer
	reason string
	files  []string
}

// diagnosticParams are the lsp_diagnostics inputs.
type diagnosticParams struct {
	Paths  []string        `json:"paths"`
	Root   string          `json:"root"`
	Limit  *float64        `json:"limit"`
	Server json.RawMessage `json:"server"`
}

// serverNames reads the server parameter, a name or a list of names. present
// is false when it is missing or an empty string, as pi-lsp treats it.
func serverNames(raw json.RawMessage) (names []string, present bool, err error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, false, nil
	}
	var one string
	if json.Unmarshal(raw, &one) == nil {
		return []string{one}, one != "", nil
	}
	if err := json.Unmarshal(raw, &names); err != nil {
		return nil, false, errors.New("server must be a string or an array of strings")
	}
	return names, true, nil
}

// filterServers keeps the servers with the requested names and rejects unknown
// names. Without a request every server is kept.
func filterServers(servers []resolvedServer, names []string, present bool) ([]resolvedServer, error) {
	if !present {
		return servers, nil
	}
	var wanted []string
	for _, name := range names {
		if name = strings.TrimSpace(name); name != "" && !slices.Contains(wanted, name) {
			wanted = append(wanted, name)
		}
	}
	if len(wanted) == 0 {
		return nil, modelError("LSP server parameter must not be blank.")
	}
	var matched []resolvedServer
	var unknown []string
	for _, name := range wanted {
		if !slices.ContainsFunc(servers, func(s resolvedServer) bool { return s.name == name }) {
			unknown = append(unknown, name)
		}
	}
	for _, server := range servers {
		if slices.Contains(wanted, server.name) {
			matched = append(matched, server)
		}
	}
	if len(unknown) > 0 {
		configured := "none"
		if len(servers) > 0 {
			configured = serverList(servers)
		}
		return nil, modelError("Unknown LSP server(s): %s. Configured LSP servers: %s. Omit the server parameter "+
			"to select matching servers automatically.", strings.Join(unknown, ", "), configured)
	}
	return matched, nil
}

func serverList(servers []resolvedServer) string {
	names := make([]string, len(servers))
	for i, server := range servers {
		names[i] = server.name
	}
	return strings.Join(names, ", ")
}

// diagnosticSelection is the outcome of routing a diagnostics request.
type diagnosticSelection struct {
	root    string
	routes  []route
	skipped []route
}

// selectDiagnosticRoutes routes a diagnostics request: default servers whose
// command is missing are skipped (and reported), explicitly named servers
// always run, and servers without matching files are dropped.
func selectDiagnosticRoutes(
	servers []resolvedServer, params diagnosticParams, cwd string, defaultLimit int,
) (diagnosticSelection, error) {
	root, err := resolveRoot(params.Root, cwd)
	if err != nil {
		return diagnosticSelection{}, err
	}
	names, present, err := serverNames(params.Server)
	if err != nil {
		return diagnosticSelection{}, err
	}
	candidates, err := filterServers(servers, names, present)
	if err != nil {
		return diagnosticSelection{}, err
	}
	selection := diagnosticSelection{root: root, skipped: []route{}, routes: []route{}}
	runnable := candidates
	if !present {
		runnable, selection.skipped = splitAvailable(candidates, root)
	}
	limit := defaultLimit
	if params.Limit != nil {
		limit = int(*params.Limit)
	}
	if selection.routes, err = discoverRoutes(runnable, root, params.Paths, limit); err != nil {
		return diagnosticSelection{}, err
	}
	if len(selection.routes) == 0 && len(selection.skipped) == 0 {
		scope := ""
		if len(params.Paths) > 0 {
			scope = " in requested paths: " + strings.Join(params.Paths, ", ")
		}
		return diagnosticSelection{}, modelError("No supported files found%s. %s", scope, supportedServersMessage)
	}
	return selection, nil
}

// splitAvailable separates default servers whose command is missing, which
// are skipped, from the servers to run.
func splitAvailable(candidates []resolvedServer, root string) (runnable []resolvedServer, skipped []route) {
	for _, server := range candidates {
		if !server.isDefault || isCommandAvailable(server.command, root, server.env) {
			runnable = append(runnable, server)
			continue
		}
		skipped = append(skipped, route{server: server, reason: server.name + " command missing", files: []string{}})
	}
	return runnable, skipped
}

// discoverRoutes finds each server's files; servers that share extensions and
// skip directories share one discovery.
func discoverRoutes(servers []resolvedServer, root string, paths []string, limit int) ([]route, error) {
	cache := map[string][]string{}
	routes := []route{}
	for _, server := range servers {
		skip := make([]string, 0, len(server.skipDirs))
		for name := range server.skipDirs {
			skip = append(skip, name)
		}
		sort.Strings(skip)
		key := strings.Join(server.extensions, "\x00") + "\x01" + strings.Join(skip, "\x00")
		files, ok := cache[key]
		if !ok {
			var err error
			if files, err = discoverSupportedFiles(server, root, paths, limit); err != nil {
				return nil, err
			}
			cache[key] = files
		}
		if len(files) > 0 {
			routes = append(routes, route{server: server, reason: server.name + " diagnostics", files: files})
		}
	}
	return routes, nil
}

// fixParams are the lsp_fix inputs.
type fixParams struct {
	Path   string `json:"path"`
	Root   string `json:"root"`
	Write  bool   `json:"write"`
	Kind   string `json:"kind"`
	Server string `json:"server"`
}

// selectFixServer picks the one server that supports the file, rejecting
// ambiguity when several match and none was named.
func selectFixServer(servers []resolvedServer, params fixParams, cwd string) (string, resolvedServer, error) {
	root, err := resolveRoot(params.Root, cwd)
	if err != nil {
		return "", resolvedServer{}, err
	}
	file := params.Path
	if !filepath.IsAbs(file) {
		file = filepath.Join(root, file)
	}
	candidates, err := filterServers(servers, []string{params.Server}, params.Server != "")
	if err != nil {
		return "", resolvedServer{}, err
	}
	var matching []resolvedServer
	for _, server := range candidates {
		if server.isSupportedFile(file) {
			matching = append(matching, server)
		}
	}
	if len(matching) == 0 {
		override := ""
		if params.Server != "" {
			override = " for server '" + params.Server + "'"
		}
		return "", resolvedServer{}, modelError("No fix route supports %s%s. %s", params.Path, override,
			supportedServersMessage)
	}
	if params.Server == "" && len(matching) > 1 {
		return "", resolvedServer{}, modelError("Multiple LSP servers support %s: %s. "+
			"Specify the server parameter for lsp_fix.", params.Path, serverList(matching))
	}
	return root, matching[0], nil
}
