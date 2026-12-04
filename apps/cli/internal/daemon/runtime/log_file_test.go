package runtime

import (
	"path/filepath"
	"testing"
)

func TestSystemLogFilePath_UsesSystemLogNextToConfig(t *testing.T) {
	profileDir := t.TempDir()
	got, err := SystemLogFilePath(filepath.Join(profileDir, "credential.yaml"))
	if err != nil {
		t.Fatalf("SystemLogFilePath: %v", err)
	}
	if want := filepath.Join(profileDir, "logs", "system.log"); got != want {
		t.Fatalf("SystemLogFilePath() = %q, want %q", got, want)
	}
}

func TestAccountLogFilePath_UsesRuntimeLogInAccountDir(t *testing.T) {
	accountDir := filepath.Join(t.TempDir(), "accounts", "user-1")
	if got, want := AccountLogFilePath(accountDir), filepath.Join(accountDir, "logs", "runtime.log"); got != want {
		t.Fatalf("AccountLogFilePath() = %q, want %q", got, want)
	}
}
