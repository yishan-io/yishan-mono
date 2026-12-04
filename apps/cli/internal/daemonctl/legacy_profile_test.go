package daemonctl

import (
	"os"
	"path/filepath"
	"testing"
)

func writeLegacyFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func readLegacyFile(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestMigrateLegacyProfileMovesEntriesUp(t *testing.T) {
	home := t.TempDir()
	legacy := LegacyProfileDir(home)
	writeLegacyFile(t, filepath.Join(legacy, "credential.yaml"), "user_id: u1\n")
	writeLegacyFile(t, filepath.Join(legacy, "accounts", "u1", "yishan.db"), "db")
	writeLegacyFile(t, filepath.Join(legacy, "logs", "system.log"), "log")
	writeLegacyFile(t, filepath.Join(legacy, "daemon.state.json"), `{"pid":1}`)
	writeLegacyFile(t, filepath.Join(legacy, "daemon.lock"), "")

	moved, err := MigrateLegacyProfile(home)
	if err != nil || !moved {
		t.Fatalf("MigrateLegacyProfile = %v, %v; want true, nil", moved, err)
	}
	if got := readLegacyFile(t, filepath.Join(home, "credential.yaml")); got != "user_id: u1\n" {
		t.Fatalf("credential = %q", got)
	}
	if got := readLegacyFile(t, filepath.Join(home, "accounts", "u1", "yishan.db")); got != "db" {
		t.Fatalf("account db = %q", got)
	}
	for _, name := range []string{"daemon.state.json", "daemon.lock"} {
		if _, err := os.Stat(filepath.Join(home, name)); !os.IsNotExist(err) {
			t.Fatalf("%s was moved, want it removed", name)
		}
	}
	if _, err := os.Stat(filepath.Join(home, "profiles")); !os.IsNotExist(err) {
		t.Fatalf("profiles/ stays after the migration: %v", err)
	}
}

func TestMigrateLegacyProfileKeepsExistingTargets(t *testing.T) {
	home := t.TempDir()
	legacy := LegacyProfileDir(home)
	writeLegacyFile(t, filepath.Join(legacy, "credential.yaml"), "legacy")
	writeLegacyFile(t, filepath.Join(legacy, "daemon.id"), "legacy-id")
	writeLegacyFile(t, filepath.Join(home, "credential.yaml"), "current")

	if _, err := MigrateLegacyProfile(home); err != nil {
		t.Fatal(err)
	}
	if got := readLegacyFile(t, filepath.Join(home, "credential.yaml")); got != "current" {
		t.Fatalf("credential = %q, want the existing target kept", got)
	}
	if got := readLegacyFile(t, filepath.Join(legacy, "credential.yaml")); got != "legacy" {
		t.Fatalf("legacy credential = %q, want it left in place", got)
	}
	if got := readLegacyFile(t, filepath.Join(home, "daemon.id")); got != "legacy-id" {
		t.Fatalf("daemon.id = %q", got)
	}
}

func TestMigrateLegacyProfileWithoutLegacyDir(t *testing.T) {
	moved, err := MigrateLegacyProfile(t.TempDir())
	if err != nil || moved {
		t.Fatalf("MigrateLegacyProfile = %v, %v; want false, nil", moved, err)
	}
}
