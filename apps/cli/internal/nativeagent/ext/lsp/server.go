package lsp

import (
	"fmt"
	"path/filepath"
	"strings"
	"time"
)

// userConfigLabel names the user's config file in model-visible messages.
const userConfigLabel = "~/.yishan/agent/lsp.json"

// resolvedServer is a ready-to-run server binding: its command, file routing
// and diagnostics timing.
type resolvedServer struct {
	name      string
	isDefault bool
	command   string
	args      []string
	// extensions are the routed file extensions, each with its leading dot.
	extensions     []string
	env            map[string]string
	initialization map[string]any
	skipDirs       map[string]bool

	diagnosticsSettle time.Duration
	pushGrace         time.Duration
	pullGrace         time.Duration
}

// bindServer turns a server spec into a runnable binding.
func bindServer(spec serverSpec) resolvedServer {
	skip := map[string]bool{}
	for _, name := range commonSkipDirectories {
		skip[name] = true
	}
	for _, name := range spec.skipDirectories {
		skip[name] = true
	}
	extensions := make([]string, len(spec.extensions))
	for i, extension := range spec.extensions {
		extensions[i] = withLeadingDot(extension)
	}
	return resolvedServer{
		name: spec.name, isDefault: spec.isDefault, command: spec.command[0], args: spec.command[1:],
		extensions: extensions, env: spec.env, initialization: spec.initialization, skipDirs: skip,
		diagnosticsSettle: spec.diagnosticsSettle, pushGrace: spec.pushGrace, pullGrace: spec.pullGrace,
	}
}

func withLeadingDot(extension string) string {
	if strings.HasPrefix(extension, ".") {
		return extension
	}
	return "." + extension
}

// extname returns a path's extension the way Node's path.extname does: a
// leading dot alone (".hidden") is not an extension.
func extname(path string) string {
	base := filepath.Base(path)
	index := strings.LastIndex(base, ".")
	if index <= 0 || base == ".." {
		return ""
	}
	return base[index:]
}

// isSupportedFile reports whether the file's extension routes to the server.
func (s resolvedServer) isSupportedFile(path string) bool {
	extension := extname(path)
	for _, candidate := range s.extensions {
		if candidate == extension {
			return true
		}
	}
	return false
}

// languageID is the LSP language id for a file.
func (s resolvedServer) languageID(path string) string {
	extension := extname(path)
	if id, ok := languageIDs[extension]; ok {
		return id
	}
	return strings.TrimPrefix(extension, ".")
}

// missingCommandHint tells how to fix a server whose command cannot be found.
func (s resolvedServer) missingCommandHint() string {
	return "Install " + s.name + " or update its command in " + userConfigLabel + "."
}

// modelError builds an error whose text the model reads; it keeps pi-lsp's
// sentence-style messages, which end with a full stop.
func modelError(format string, args ...any) error { return fmt.Errorf(format, args...) }
