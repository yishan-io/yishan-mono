package config

import "path/filepath"

// The Yishan home is split by what a directory holds, not by who it belongs
// to: local data never depends on the cloud account.
const (
	// DataDirName holds the local data worth backing up: the database,
	// memory, task templates and browser history.
	DataDirName = "data"
	// CloudDirName holds the optional cloud account: credential.yaml only.
	// Removing it signs out and leaves local data as it is.
	CloudDirName = "cloud"
	// RunDirName holds the running daemon's state and lock files.
	RunDirName = "run"
	// LogDirName holds the daemon log.
	LogDirName = "logs"
	// CacheDirName holds files that are downloaded again when missing.
	CacheDirName = "cache"
	// ToolsDirName holds external tools Yishan downloads on demand, such as
	// open-computer-use.
	ToolsDirName = "tools"
)

// HomePath returns a path inside the Yishan home.
func HomePath(elem ...string) (string, error) {
	yishanHome, err := HomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(append([]string{yishanHome}, elem...)...), nil
}

// DataDir returns the local data directory of the Yishan home.
func DataDir() (string, error) {
	return HomePath(DataDirName)
}

// RunDir returns the directory of the running daemon's state and lock files.
func RunDir() (string, error) {
	return HomePath(RunDirName)
}

// LogDir returns the daemon log directory.
func LogDir() (string, error) {
	return HomePath(LogDirName)
}

// CacheDir returns the cache directory of the Yishan home.
func CacheDir() (string, error) {
	return HomePath(CacheDirName)
}
