package runtime

import (
	"path/filepath"
	"testing"
)

func TestResolveLogFilePath_UsesSystemLog(t *testing.T) {
	credentialPath := filepath.Join(t.TempDir(), "credential.yaml")

	got, err := ResolveLogFilePath(credentialPath)
	if err != nil {
		t.Fatalf("ResolveLogFilePath: %v", err)
	}
	want := filepath.Join(filepath.Dir(credentialPath), LogDirName, SystemLogFileName)
	if got != want {
		t.Fatalf("system log path = %q, want %q", got, want)
	}
}
