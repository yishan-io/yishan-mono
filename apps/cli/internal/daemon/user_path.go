package daemon

import (
	"os"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/platform/shellenv"
)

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
