package config

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/viper"
)

// Config file keys for API credential storage.
// All credential reads/writes use these constants to prevent key-string drift.
const (
	DirName = ".yishan"

	// HomeEnvKey names the environment variable that replaces the Yishan
	// home (~/.yishan) with another absolute directory, such as the
	// development app's ~/.yishan-dev.
	HomeEnvKey = "YISHAN_HOME"

	// CredentialFileName is the credential file at the root of the Yishan home.
	CredentialFileName = "credential.yaml"

	// ContextDirName is the per-project context directory, linked into each
	// worktree and stored under ~/.yishan/contexts.
	ContextDirName = ".my-context"

	// AccountDirName is the per-account layer under the Yishan home:
	// accounts/<userId>/ holds the account-scoped data files.
	AccountDirName = "accounts"

	// KeyUserID records the active account in credential.yaml. It is the
	// account pointer used to resolve the per-account data directory; it is
	// informational here (not reloaded by ReloadAuthConfig) because path
	// resolution reads the credential file directly.
	KeyUserID = "user_id"

	KeyAPIBaseURL               = "api_base_url"
	KeyAPIToken                 = "api_token"
	KeyAPIRefreshToken          = "api_refresh_token"
	KeyAPIAccessTokenExpiresAt  = "api_access_token_expires_at"
	KeyAPIRefreshTokenExpiresAt = "api_refresh_token_expires_at"

	KeyMemorySummarizerEnabled = "memory.summarizer.enabled"
	KeyMemorySummarizerModel   = "memory.summarizer.model"
)

// HomeDir returns the Yishan home: $YISHAN_HOME when it is set, which must be
// an absolute path, else ~/.yishan. Every file Yishan keeps lives under it.
func HomeDir() (string, error) {
	if custom := strings.TrimSpace(os.Getenv(HomeEnvKey)); custom != "" {
		if !filepath.IsAbs(custom) {
			return "", fmt.Errorf("%s must be an absolute path, got %q", HomeEnvKey, custom)
		}
		return filepath.Clean(custom), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("resolve user home dir: %w", err)
	}
	return filepath.Join(home, DirName), nil
}

// IsDefaultHome reports whether the Yishan home is ~/.yishan. What every home
// shares is written by the default home only: the agent hooks in the user's
// agent configs, and the context links in the user's own clones.
func IsDefaultHome() bool {
	yishanHome, err := HomeDir()
	if err != nil {
		return false
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return false
	}
	return yishanHome == filepath.Join(home, DirName)
}

// IsInHome reports whether path lies inside the Yishan home.
func IsInHome(path string) bool {
	yishanHome, err := HomeDir()
	if err != nil {
		return false
	}
	rel, err := filepath.Rel(yishanHome, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

type APIConfig struct {
	BaseURL               string
	Token                 string
	RefreshToken          string
	AccessTokenExpiresAt  string
	RefreshTokenExpiresAt string
}

type DaemonConfig struct {
	Host         string
	Port         int
	RelayEnabled bool
	RelayURL     string
	RelayToken   string // static JWT for local dev; bypasses API token minting
}

type Config struct {
	LogLevel   string
	LogFormat  string
	ConfigPath string
	// UserID mirrors the active account recorded in credential.yaml. It is
	// informational: account data dir resolution reads the file directly, so
	// ReloadAuthConfig intentionally does not refresh it.
	UserID string
	API    APIConfig
	Daemon DaemonConfig
}

func Load(v *viper.Viper, explicitConfigPath string) (Config, error) {
	configPath, err := ResolveConfigPath(v, explicitConfigPath)
	if err != nil {
		return Config{}, err
	}

	return Config{
		LogLevel:   v.GetString("log_level"),
		LogFormat:  v.GetString("log_format"),
		ConfigPath: configPath,
		UserID:     v.GetString(KeyUserID),
		API: APIConfig{
			BaseURL:               v.GetString(KeyAPIBaseURL),
			Token:                 v.GetString(KeyAPIToken),
			RefreshToken:          v.GetString(KeyAPIRefreshToken),
			AccessTokenExpiresAt:  v.GetString(KeyAPIAccessTokenExpiresAt),
			RefreshTokenExpiresAt: v.GetString(KeyAPIRefreshTokenExpiresAt),
		},
		Daemon: DaemonConfig{
			Host:         v.GetString("daemon_host"),
			Port:         v.GetInt("daemon_port"),
			RelayEnabled: v.GetBool("daemon_relay_enabled"),
			RelayURL:     v.GetString("daemon_relay_url"),
			RelayToken:   v.GetString("daemon_relay_token"),
		},
	}, nil
}

// ResolveConfigPath returns the config file in use: the one viper loaded, else the explicit path, else the default.
func ResolveConfigPath(v *viper.Viper, explicitConfigPath string) (string, error) {
	if used := v.ConfigFileUsed(); used != "" {
		return used, nil
	}
	if explicitConfigPath != "" {
		return explicitConfigPath, nil
	}

	return DefaultConfigPath()
}

// DefaultConfigPath returns the credential file at the root of the Yishan home.
func DefaultConfigPath() (string, error) {
	yishanHome, err := HomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(yishanHome, CredentialFileName), nil
}

// ResolveAccountDataDir returns the per-account data directory for the given
// credential file path: accounts/<userId>/ next to it. When user_id is
// unknown (first login, env-var credentials) or the credential file is missing
// or unreadable, it falls back to the credential file's directory. It never
// returns an error; callers treat the returned dir as authoritative.
func ResolveAccountDataDir(configPath string) (string, error) {
	userID := ReadUserIDFromConfig(configPath)
	if !IsSafeAccountUserID(userID) {
		return filepath.Dir(configPath), nil
	}
	return filepath.Join(filepath.Dir(configPath), AccountDirName, userID), nil
}

// IsSafeAccountUserID reports whether userID can be used as one account-directory path segment.
func IsSafeAccountUserID(userID string) bool {
	return userID != "" &&
		userID != "." &&
		userID != ".." &&
		!strings.ContainsAny(userID, "/\\\x00\r\n")
}

// ReadUserIDFromConfig returns the user_id recorded in the credential file at
// configPath, or "" when it is absent or the file cannot be read.
func ReadUserIDFromConfig(configPath string) string {
	if configPath == "" {
		return ""
	}
	v := viper.New()
	v.SetConfigFile(configPath)
	v.SetConfigType("yaml")
	if err := v.ReadInConfig(); err != nil {
		return ""
	}
	return strings.TrimSpace(v.GetString(KeyUserID))
}
