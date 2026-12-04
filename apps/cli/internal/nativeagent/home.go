package nativeagent

import (
	"path/filepath"

	"yishan/apps/cli/internal/platform/config"
)

// HomeDir returns ~/.yishan/agent, the home of the Yishan agent's files
// (settings, model catalogs, user skills, sessions, the credential key file).
// It is separate from the managed pi home.
func HomeDir() (string, error) {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(yishanHome, "agent"), nil
}

// SessionsDir returns the root of the session transcripts under home; each
// cwd gets its own subdirectory under it.
func SessionsDir(home string) string {
	return filepath.Join(home, "sessions")
}
