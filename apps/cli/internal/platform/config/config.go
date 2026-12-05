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

	// CredentialFileName is the cloud account's credential file, in the
	// cloud directory of the Yishan home.
	CredentialFileName = "credential.yaml"

	// DefaultContextDirName is the per-project context link of the default
	// home, ~/.yishan; ContextDirName gives the current home's.
	DefaultContextDirName = ".my-context"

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
	API        APIConfig
	Daemon     DaemonConfig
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

// DefaultConfigPath returns the credential file in the cloud directory of the Yishan home.
func DefaultConfigPath() (string, error) {
	return HomePath(CloudDirName, CredentialFileName)
}
