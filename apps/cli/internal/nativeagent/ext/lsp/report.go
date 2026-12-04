package lsp

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// formatDiagnostics writes a summary line followed by one line per diagnostic.
func formatDiagnostics(server resolvedServer, entries []diagnosticEntry) string {
	var lines []string
	for _, entry := range entries {
		if len(entry.Diagnostics) == 0 {
			lines = append(lines, entry.Path+": no diagnostics")
			continue
		}
		for _, d := range entry.Diagnostics {
			source := d.Source
			if source == "" {
				source = server.name
			}
			code := ""
			if len(d.Code) > 0 {
				code = " " + codeText(d.Code)
			}
			lines = append(lines, fmt.Sprintf("%s:%d:%d: %s %s%s: %s", entry.Path, d.Range.Start.Line+1,
				d.Range.Start.Character+1, severityName(d.Severity), source, code, d.Message))
		}
	}
	total := summarize(entries)
	header := fmt.Sprintf("%s LSP diagnostics: %d diagnostic(s) across %d file(s).", server.name,
		total.Diagnostics, total.Files)
	return strings.Join(append([]string{header, ""}, lines...), "\n")
}

// codeText renders a diagnostic code: a string as is, a number as written.
func codeText(raw []byte) string {
	var text string
	if json.Unmarshal(raw, &text) == nil {
		return text
	}
	return string(raw)
}

func severityName(severity *int) string {
	if severity == nil {
		return "diagnostic"
	}
	switch *severity {
	case 1:
		return "error"
	case 2:
		return "warning"
	case 3:
		return "info"
	case 4:
		return "hint"
	}
	return "diagnostic"
}

// formatEditSummary reports a fix's outcome; a preview also shows the text.
func formatEditSummary(serverName, root, file string, changed, write bool, text string) string {
	status := "left unchanged"
	if changed {
		status = "computed changes for"
		if write {
			status = "updated"
		}
	}
	summaryLine := fmt.Sprintf("%s LSP fix %s %s.", serverName, status, relativeTo(root, file))
	if write || !changed {
		return summaryLine
	}
	return summaryLine + "\n\n" + text
}

// reportSkippedServers decides whether skipped default servers are worth a
// line in the result. When something ran, they are reported only if an
// explicitly requested path is in scope for them; when nothing ran, the list
// explains why (for a workspace-wide scan in full). Servers whose languages
// are not in scope stay quiet, so a scan does not list every uninstalled
// catalog server.
func reportSkippedServers(skipped []route, ran int, paths []string, root string) bool {
	if ran == 0 && len(paths) == 0 {
		return true
	}
	if len(paths) == 0 {
		return false
	}
	for _, skippedRoute := range skipped {
		for _, entry := range paths {
			if entry != "" && pathInScopeForServer(entry, root, skippedRoute.server) {
				return true
			}
		}
	}
	return false
}

// pathInScopeForServer: a directory is always in scope (the server would scan
// it), a file only when its extension matches. A missing path falls back to
// its extension, so a typo or a file not yet created still names the server.
func pathInScopeForServer(entry, root string, server resolvedServer) bool {
	resolved := entry
	if !filepath.IsAbs(resolved) {
		resolved = filepath.Join(root, resolved)
	}
	if info, err := os.Stat(resolved); err == nil && info.IsDir() {
		return true
	}
	extension := strings.ToLower(extname(entry))
	if extension == "" {
		return false
	}
	for _, candidate := range server.extensions {
		if strings.ToLower(candidate) == extension {
			return true
		}
	}
	return false
}
