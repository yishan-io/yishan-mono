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

func TestHomeDirDefaultsToDotYishan(t *testing.T) {
	userHome := t.TempDir()
	t.Setenv("HOME", userHome)
	t.Setenv("USERPROFILE", userHome)
	t.Setenv(HomeEnvKey, "")

	got, err := HomeDir()
	if err != nil {
		t.Fatalf("HomeDir: %v", err)
	}
	if want := filepath.Join(userHome, DirName); got != want {
		t.Fatalf("HomeDir = %q, want %q", got, want)
	}
}

func TestHomeDirUsesYishanHome(t *testing.T) {
	custom := filepath.Join(t.TempDir(), "yishan-dev")
	t.Setenv(HomeEnvKey, custom+string(filepath.Separator))

	got, err := HomeDir()
	if err != nil {
		t.Fatalf("HomeDir: %v", err)
	}
	if got != custom {
		t.Fatalf("HomeDir = %q, want %q", got, custom)
	}
	configPath, err := DefaultConfigPath()
	if err != nil {
		t.Fatalf("DefaultConfigPath: %v", err)
	}
	if want := filepath.Join(custom, CredentialFileName); configPath != want {
		t.Fatalf("DefaultConfigPath = %q, want %q", configPath, want)
	}
}

func TestHomeDirRejectsRelativeYishanHome(t *testing.T) {
	t.Setenv(HomeEnvKey, "relative/home")

	if _, err := HomeDir(); err == nil {
		t.Fatal("HomeDir accepted a relative YISHAN_HOME")
	}
}

func TestIsDefaultHomeAndIsInHome(t *testing.T) {
	userHome := t.TempDir()
	t.Setenv("HOME", userHome)
	t.Setenv("USERPROFILE", userHome)
	t.Setenv(HomeEnvKey, "")
	if !IsDefaultHome() {
		t.Fatal("~/.yishan is not the default home")
	}
	t.Setenv(HomeEnvKey, filepath.Join(userHome, DirName))
	if !IsDefaultHome() {
		t.Fatal("YISHAN_HOME=~/.yishan is not the default home")
	}

	devHome := filepath.Join(userHome, ".yishan-dev")
	t.Setenv(HomeEnvKey, devHome)
	if IsDefaultHome() {
		t.Fatal("~/.yishan-dev is the default home")
	}
	if !IsInHome(filepath.Join(devHome, "worktrees", "repo", "ws")) || !IsInHome(devHome) {
		t.Fatal("a path inside the home is outside it")
	}
	if IsInHome(filepath.Join(userHome, DirName, "worktrees")) || IsInHome(devHome+"-other") {
		t.Fatal("a path outside the home is inside it")
	}
}
