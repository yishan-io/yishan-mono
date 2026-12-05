package daemon

import (
	"os"
	"path/filepath"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/shellenv"
)

// dropInheritedSession clears what a Yishan terminal put in the daemon's
// environment when the daemon was started from one, as a dev daemon run from
// the released app's terminal is: that app's session variables, its bin on
// PATH and its zsh wrapper. Every process the daemon starts inherits its
// environment; with these, a dev home's agent wrappers called the released
// app's, and its hooks reported to the released app.
func dropInheritedSession() {
	home, err := config.HomeDir()
	if err != nil {
		return
	}
	before := os.Environ()
	after := shellenv.WithoutInheritedSession(before, filepath.Join(home, "bin"))
	kept := map[string]string{}
	for _, entry := range after {
		key, value, _ := strings.Cut(entry, "=")
		kept[key] = value
	}
	var dropped []string
	for _, entry := range before {
		key, value, _ := strings.Cut(entry, "=")
		switch newValue, ok := kept[key]; {
		case !ok:
			_ = os.Unsetenv(key)
			dropped = append(dropped, key)
		case newValue != value:
			_ = os.Setenv(key, newValue)
			dropped = append(dropped, key)
		}
	}
	if len(dropped) > 0 {
		log.Info().Strs("variables", dropped).Msg("daemon: cleared what a Yishan terminal set in its environment")
	}
}

// useUserPath gives the daemon the PATH of the user's login shell, once, as
// it starts. The Yishan agent's tools, PiG's bash among them, run with the
// daemon's own environment, and a daemon the desktop app started has only the
// system's minimal PATH. A change to the user's shell files takes effect when
// the daemon restarts. (Terminals differ: each starts a login shell, which
// reads the shell files itself; PiG's bash runs a plain, non-login shell.)
func useUserPath() {
	path := shellenv.FreshUserPath(os.Getenv("PATH"), os.Getenv("SHELL"))
	if path == os.Getenv("PATH") {
		return
	}
	if err := os.Setenv("PATH", path); err != nil {
		log.Warn().Err(err).Msg("daemon: could not use the login shell's PATH")
		return
	}
	log.Info().Str("path", path).Msg("daemon: runs tools with the login shell's PATH")
}
