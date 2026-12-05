package config

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/spf13/viper"
)

func TestLoadKeepsConfigPathAndTokens(t *testing.T) {
	dir := t.TempDir()
	configPath := filepath.Join(dir, "credential.yaml")
	writeTestFile(t, configPath, "api_token: tok\n")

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
	if cfg.API.Token != "tok" || cfg.ConfigPath != configPath {
		t.Fatalf("config = %+v", cfg)
	}
}

func TestLayoutPathsLiveInTheYishanHome(t *testing.T) {
	home := t.TempDir()
	t.Setenv(HomeEnvKey, home)

	credential, err := DefaultConfigPath()
	if err != nil || credential != filepath.Join(home, "cloud", "credential.yaml") {
		t.Fatalf("DefaultConfigPath = %q, %v", credential, err)
	}
	for name, resolve := range map[string]func() (string, error){
		"data": DataDir, "run": RunDir, "logs": LogDir, "cache": CacheDir,
	} {
		if got, err := resolve(); err != nil || got != filepath.Join(home, name) {
			t.Fatalf("%s dir = %q, %v", name, got, err)
		}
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
	if want := filepath.Join(custom, CloudDirName, CredentialFileName); configPath != want {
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

func TestContextDirNameFollowsTheHomeName(t *testing.T) {
	userHome := t.TempDir()
	t.Setenv("HOME", userHome)
	t.Setenv("USERPROFILE", userHome)
	cases := map[string]string{
		"":                                     DefaultContextDirName,
		filepath.Join(userHome, ".yishan-dev"): ".dev-context",
		filepath.Join(userHome, "yishan-dev"):  DefaultContextDirName,
		filepath.Join(userHome, ".yishan-"):    DefaultContextDirName,
		filepath.Join(userHome, ".yishan-a.b"): DefaultContextDirName,
		filepath.Join(userHome, "elsewhere"):   DefaultContextDirName,
	}
	for home, want := range cases {
		t.Setenv(HomeEnvKey, home)
		if got := ContextDirName(); got != want {
			t.Errorf("ContextDirName() with home %q = %q, want %q", home, got, want)
		}
	}
	t.Setenv(HomeEnvKey, filepath.Join(userHome, ".yishan-dev"))
	if !LinksOutsideHome() {
		t.Error("a home with its own link name should link outside it")
	}
	t.Setenv(HomeEnvKey, filepath.Join(userHome, "elsewhere"))
	if LinksOutsideHome() {
		t.Error("a home sharing .my-context should link only inside it")
	}
}
