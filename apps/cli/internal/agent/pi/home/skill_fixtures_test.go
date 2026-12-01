package home

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func skipHermeticBinaryResolutionOnWindows(t *testing.T) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("hermetic fake-binary resolution is unix-only")
	}
}

// stubManagedPiEnvWithFakeBinary swaps managedPiEnvBase for a controlled PATH
// containing a fake <binary> executable, so commands resolve binaries
// hermetically without spawning a login shell. It returns the resolved fake
// binary path.
func stubManagedPiEnvWithFakeBinary(t *testing.T, binary string) string {
	t.Helper()
	binDir := t.TempDir()
	fakePath := filepath.Join(binDir, binary)
	if err := os.WriteFile(fakePath, []byte("#!/bin/sh\nexit 0\n"), 0o755); err != nil {
		t.Fatalf("write fake %s binary: %v", binary, err)
	}
	original := managedPiEnvBase
	managedPiEnvBase = func() []string { return []string{"PATH=" + binDir} }
	t.Cleanup(func() { managedPiEnvBase = original })
	return fakePath
}
