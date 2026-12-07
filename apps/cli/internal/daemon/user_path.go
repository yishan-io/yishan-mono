package daemon

import (
	"os"
	"path/filepath"
	"slices"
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

// useLoginShellEnv gives the daemon, once, as it starts, what it needs from
// the environment of the user's login shell: its PATH and proxy settings. A
// daemon the desktop app started has only the system's minimal environment,
// and every process it starts inherits the daemon's: the Yishan agent's tools
// (PiG's bash among them) and the gh and git it runs. A change to the user's
// shell files takes effect when the daemon restarts. (Terminals differ: each
// starts a login shell, which reads the shell files itself; PiG's bash runs a
// plain, non-login shell.)
func useLoginShellEnv() {
	loginEnv := shellenv.ReadLoginShellEnv(os.Getenv("SHELL"))
	useUserPath(shellenv.ValueOrDefault(loginEnv, "PATH", ""))
	useUserProxy(loginEnv)
}

// useUserPath puts the login shell's PATH first on the daemon's.
func useUserPath(loginPath string) {
	path := shellenv.UserPath(os.Getenv("PATH"), loginPath)
	if path == os.Getenv("PATH") {
		return
	}
	if err := os.Setenv("PATH", path); err != nil {
		log.Warn().Err(err).Msg("daemon: could not use the login shell's PATH")
		return
	}
	log.Info().Str("path", path).Msg("daemon: runs tools with the login shell's PATH")
}

// useUserProxy takes the proxy settings of the login shell the daemon has
// none of: behind a VPN, gh and git reach GitHub only through the proxy, and
// the shell files are where users set it. A setting the daemon was started
// with stays. Values are not logged: a proxy URL can carry a password.
func useUserProxy(loginEnv []string) {
	var used []string
	for key, value := range shellenv.ProxyEnv(loginEnv) {
		if _, set := os.LookupEnv(key); set {
			continue
		}
		if err := os.Setenv(key, value); err != nil {
			log.Warn().Err(err).Str("variable", key).Msg("daemon: could not use the login shell's proxy setting")
			continue
		}
		used = append(used, key)
	}
	if len(used) > 0 {
		slices.Sort(used)
		log.Info().Strs("variables", used).Msg("daemon: uses the login shell's proxy settings")
	}
}
