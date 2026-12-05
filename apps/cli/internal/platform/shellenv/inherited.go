package shellenv

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// terminalSessionEnvKeys are set for one Yishan terminal or agent session: its
// identity and the endpoints its hooks report to (agent/env). A daemon started
// from such a terminal must not inherit them, or every process it starts
// reports to that terminal's app.
var terminalSessionEnvKeys = []string{
	"YISHAN_DAEMON_WS_URL", "YISHAN_HOOK_INGRESS_URL", "YISHAN_OBSERVER_TOKEN",
	"YISHAN_WORKSPACE_ID", "YISHAN_PROJECT_ID", "YISHAN_TAB_ID", "YISHAN_PANE_ID",
	"YISHAN_NOTIFY_SCRIPT_PATH", "YISHAN_MANAGED_HOOK", "YISHAN_HOOK_NAME", "YISHAN_WORKSPACE_PATH",
}

// WithoutInheritedSession returns env without what a Yishan terminal put in it,
// for a daemon started from one (a dev daemon run from the released app's
// terminal): the session variables, the bin directory of any other Yishan
// home on PATH, and a Yishan zsh wrapper as ZDOTDIR, which gives way to the
// user's own. ownBinDir, this home's bin, stays.
func WithoutInheritedSession(env []string, ownBinDir string) []string {
	out := make([]string, 0, len(env))
	for _, entry := range env {
		key, _, _ := strings.Cut(entry, "=")
		if !slices.Contains(terminalSessionEnvKeys, key) && key != ManagedRuntimeOrigZdotdirEnvKey &&
			key != "ZDOTDIR" {
			out = append(out, entry)
		}
	}
	if path, ok := lookup(env, "PATH"); ok {
		out = Upsert(out, "PATH", withoutForeignBinDirs(path, ownBinDir))
	}
	if zdotdir, ok := lookup(env, "ZDOTDIR"); ok && !isZshWrapperDir(zdotdir) {
		out = Upsert(out, "ZDOTDIR", zdotdir)
	} else if orig, ok := lookup(env, ManagedRuntimeOrigZdotdirEnvKey); ok && !isZshWrapperDir(orig) &&
		orig != ValueOrDefault(env, "HOME", "") {
		out = Upsert(out, "ZDOTDIR", orig)
	}
	return out
}

func lookup(env []string, key string) (string, bool) {
	for i := len(env) - 1; i >= 0; i-- {
		if value, found := strings.CutPrefix(env[i], key+"="); found {
			return value, true
		}
	}
	return "", false
}

func withoutForeignBinDirs(path, ownBinDir string) string {
	var kept []string
	for _, dir := range filepath.SplitList(path) {
		if filepath.Clean(dir) == filepath.Clean(ownBinDir) || !isYishanBinDir(dir) {
			kept = append(kept, dir)
		}
	}
	return strings.Join(kept, string(os.PathListSeparator))
}

// isYishanBinDir reports whether dir is the bin directory of a Yishan home:
// its agent wrappers sit beside the home's lib/common.sh.
func isYishanBinDir(dir string) bool {
	if dir == "" {
		return false
	}
	if _, err := os.Stat(filepath.Join(dir, "..", "lib", "common.sh")); err != nil {
		return false
	}
	return isYishanWrapper(filepath.Join(dir, "claude"))
}

// isYishanWrapper reports whether file is a Yishan wrapper script: its second
// line starts with "# yishan " (agent/setup's assets/bin).
func isYishanWrapper(file string) bool {
	data, err := os.ReadFile(file)
	if err != nil {
		return false
	}
	lines := strings.SplitN(string(data), "\n", 3)
	return len(lines) > 1 && strings.HasPrefix(lines[1], "# yishan ")
}
