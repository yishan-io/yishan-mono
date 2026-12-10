package claude

import (
	"os"
	"path/filepath"
	"testing"
)

func TestConfigDir(t *testing.T) {
	t.Setenv(configDirEnvKey, "/custom/claude")
	if got := ConfigDir(); got != "/custom/claude" {
		t.Fatalf("with env = %q", got)
	}
	t.Setenv(configDirEnvKey, "")
	home, err := os.UserHomeDir()
	if err != nil {
		t.Skip("no home directory")
	}
	if got := ConfigDir(); got != filepath.Join(home, ".claude") {
		t.Fatalf("default = %q", got)
	}
}
