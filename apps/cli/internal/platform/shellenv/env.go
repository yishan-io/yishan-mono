package shellenv

import (
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/platform/config"
)

func ValueOrDefault(env []string, key string, fallback string) string {
	prefix := key + "="
	for _, entry := range env {
		if strings.HasPrefix(entry, prefix) && len(entry) > len(prefix) {
			return strings.TrimPrefix(entry, prefix)
		}
	}
	return fallback
}

func Upsert(env []string, key string, value string) []string {
	prefix := key + "="
	for index, entry := range env {
		if strings.HasPrefix(entry, prefix) {
			env[index] = prefix + value
			return env
		}
	}
	return append(env, prefix+value)
}

func prependPathValue(pathValue string, directory string) string {
	if directory == "" {
		return pathValue
	}
	if pathValue == "" {
		return directory
	}
	return directory + string(os.PathListSeparator) + pathValue
}

func CommonUserBinDirectories() []string {
	directories := []string{"/opt/homebrew/bin", "/usr/local/bin"}
	homeDir, err := os.UserHomeDir()
	if err != nil || homeDir == "" {
		return directories
	}

	if yishanHome, err := config.HomeDir(); err == nil {
		directories = append(directories, filepath.Join(yishanHome, "bin"))
	}
	return append(directories,
		filepath.Join(homeDir, ".opencode", "bin"),
		filepath.Join(homeDir, ".local", "bin"),
		filepath.Join(homeDir, ".bun", "bin"),
		filepath.Join(homeDir, ".npm-global", "bin"),
		filepath.Join(homeDir, "go", "bin"),
		filepath.Join(homeDir, ".cargo", "bin"),
	)
}
