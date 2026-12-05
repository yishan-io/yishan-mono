package catalog

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeFakeCLIBin(t *testing.T, dir, name, output string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	script := "#!/bin/sh\nprintf '%s\\n' \"" + output + "\"\n"
	if err := os.WriteFile(path, []byte(script), 0o755); err != nil {
		t.Fatalf("write fake binary: %v", err)
	}
	return path
}

func TestResolveCLIBinaryFindsBinaryFromEnv(t *testing.T) {
	tmpDir := t.TempDir()
	fakePi := writeFakeCLIBin(t, tmpDir, "pi", "fake-provider/fake-model")
	env := []string{"PATH=" + tmpDir}

	path, err := resolveCLIBinary("pi", env)
	if err != nil {
		t.Fatalf("resolveCLIBinary() error = %v", err)
	}
	if path != fakePi {
		t.Fatalf("resolveCLIBinary() = %q, want %q", path, fakePi)
	}
}

func TestResolveCLIBinaryMissingFromEnv(t *testing.T) {
	tmpDir := t.TempDir()
	env := []string{"PATH=" + tmpDir}

	_, err := resolveCLIBinary("pi", env)
	if err == nil {
		t.Fatal("resolveCLIBinary() expected error for missing binary")
	}
	if !strings.Contains(err.Error(), "pi not found in resolved PATH") {
		t.Fatalf("resolveCLIBinary() error = %v, want missing-binary message", err)
	}
}
