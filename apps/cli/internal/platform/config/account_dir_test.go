package config

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/spf13/viper"
)

func TestResolveAccountDataDir_UsesAccountDirWhenUserIDPresent(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "credential.yaml")
	writeTestFile(t, configPath, "user_id: user_123\napi_token: tok\n")

	dataDir, err := ResolveAccountDataDir(configPath)
	if err != nil {
		t.Fatalf("ResolveAccountDataDir error: %v", err)
	}
	want := filepath.Join(dir, AccountDirName, "user_123")
	if dataDir != want {
		t.Fatalf("dataDir = %q, want %q", dataDir, want)
	}
}

func TestResolveAccountDataDir_FallsBackToEnvRootForUnsafeUserID(t *testing.T) {
	for _, userID := range []string{"../../other-account", "victim/../other", "victim/."} {
		t.Run(userID, func(t *testing.T) {
			dir := t.TempDir()
			configPath := filepath.Join(dir, "credential.yaml")
			writeTestFile(t, configPath, "user_id: "+userID+"\n")

			dataDir, err := ResolveAccountDataDir(configPath)
			if err != nil {
				t.Fatalf("ResolveAccountDataDir error: %v", err)
			}
			if dataDir != dir {
				t.Fatalf("dataDir = %q, want env root %q", dataDir, dir)
			}
		})
	}
}

func TestResolveAccountDataDir_FallsBackToEnvRootWhenUserIDAbsent(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "credential.yaml")
	writeTestFile(t, configPath, "api_token: tok\n")

	dataDir, err := ResolveAccountDataDir(configPath)
	if err != nil {
		t.Fatalf("ResolveAccountDataDir error: %v", err)
	}
	if dataDir != dir {
		t.Fatalf("dataDir = %q, want env root %q", dataDir, dir)
	}
}

func TestResolveAccountDataDir_FallsBackToEnvRootWhenCredentialMissing(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "credential.yaml")

	dataDir, err := ResolveAccountDataDir(configPath)
	if err != nil {
		t.Fatalf("ResolveAccountDataDir error: %v", err)
	}
	if dataDir != dir {
		t.Fatalf("dataDir = %q, want env root %q", dataDir, dir)
	}
}

func TestResolveAccountDataDir_EmptyConfigPathFallsBackToDot(t *testing.T) {
	dataDir, err := ResolveAccountDataDir("")
	if err != nil {
		t.Fatalf("ResolveAccountDataDir error: %v", err)
	}
	if dataDir != "." {
		t.Fatalf("dataDir = %q, want %q", dataDir, ".")
	}
}

func TestLoadReadsUserID(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "credential.yaml")
	writeTestFile(t, configPath, "user_id: user_123\napi_token: tok\n")

	v := viper.New()
	v.SetConfigFile(configPath)
	v.SetConfigType("yaml")
	if err := v.ReadInConfig(); err != nil {
		t.Fatalf("ReadInConfig error: %v", err)
	}

	cfg, err := Load(v, configPath)
	if err != nil {
		t.Fatalf("Load error: %v", err)
	}
	if cfg.UserID != "user_123" || cfg.ConfigPath != configPath {
		t.Fatalf("config = %+v", cfg)
	}
}

func writeTestFile(t *testing.T, path string, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("MkdirAll(%q): %v", filepath.Dir(path), err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("WriteFile(%q): %v", path, err)
	}
}
