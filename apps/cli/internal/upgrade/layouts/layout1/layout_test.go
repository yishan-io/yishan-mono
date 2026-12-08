package layout1

import (
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

// migrateHomeLayout plans and applies the layout step on its own.
func migrateHomeLayout(home string) (bool, error) {
	moves, err := planLayout(home)
	if err != nil {
		return false, err
	}
	report := &layouttest.Report{}
	if err := applyLayout(home, moves, report); err != nil {
		return false, err
	}
	return len(report.DoneLines) > 0, nil
}

func TestMigrateHomeLayoutFromLegacyProfile(t *testing.T) {
	home := t.TempDir()
	legacy := legacyProfileDir(home)
	account := filepath.Join(legacy, "accounts", "u1")
	layouttest.WriteFile(t, filepath.Join(legacy, "credential.yaml"), "user_id: u1\n")
	layouttest.WriteFile(t, filepath.Join(legacy, "daemon.id"), "node-1")
	layouttest.WriteFile(t, filepath.Join(legacy, "daemon.settings.json"), "{}")
	layouttest.WriteFile(t, filepath.Join(legacy, "token-usage-model-pricing.json"), "prices")
	layouttest.WriteFile(t, filepath.Join(legacy, "logs", "system.log"), "log")
	layouttest.WriteFile(t, filepath.Join(legacy, "daemon.state.json"), `{"pid":0}`)
	layouttest.WriteFile(t, filepath.Join(legacy, "daemon.lock"), "")
	layouttest.WriteFile(t, filepath.Join(account, "yishan.db"), "db")
	layouttest.WriteFile(t, filepath.Join(account, "yishan.db-wal"), "wal")
	layouttest.WriteFile(t, filepath.Join(account, "memory", "memory.db"), "index")
	layouttest.WriteFile(t, filepath.Join(account, "task-templates.json"), "templates")

	moved, err := migrateHomeLayout(home)
	if err != nil || !moved {
		t.Fatalf("MigrateHomeLayout = %v, %v; want true, nil", moved, err)
	}
	want := map[string]string{
		"cloud/credential.yaml":                "user_id: u1\n",
		"daemon.id":                            "node-1",
		"daemon.settings.json":                 "{}",
		"cache/token-usage-model-pricing.json": "prices",
		"logs/system.log":                      "log",
		"data/yishan.db":                       "db",
		"data/yishan.db-wal":                   "wal",
		"data/memory/memory.db":                "index",
		"data/task-templates.json":             "templates",
	}
	for rel, content := range want {
		if got := layouttest.ReadFile(t, filepath.Join(home, rel)); got != content {
			t.Fatalf("%s = %q, want %q", rel, got, content)
		}
	}
	layouttest.AssertMissing(t, filepath.Join(home, "daemon.state.json"))
	layouttest.AssertMissing(t, filepath.Join(home, "daemon.lock"))
	layouttest.AssertMissing(t, filepath.Join(home, "profiles"))
}

func TestMigrateHomeLayoutFromAccountsAtHomeRoot(t *testing.T) {
	home := t.TempDir()
	layouttest.WriteFile(t, filepath.Join(home, "credential.yaml"), "token")
	layouttest.WriteFile(t, filepath.Join(home, "accounts", "u1", "yishan.db"), "db")
	layouttest.WriteFile(t, filepath.Join(home, "accounts", "u1", "browser-history.jsonl"), "history")

	if _, err := migrateHomeLayout(home); err != nil {
		t.Fatal(err)
	}
	if got := layouttest.ReadFile(t, filepath.Join(home, "data", "yishan.db")); got != "db" {
		t.Fatalf("data/yishan.db = %q", got)
	}
	if got := layouttest.ReadFile(t, filepath.Join(home, "data", "browser-history.jsonl")); got != "history" {
		t.Fatalf("data/browser-history.jsonl = %q", got)
	}
	if got := layouttest.ReadFile(t, filepath.Join(home, "cloud", "credential.yaml")); got != "token" {
		t.Fatalf("cloud/credential.yaml = %q", got)
	}
	layouttest.AssertMissing(t, filepath.Join(home, "accounts"))
}

func TestMigrateHomeLayoutMovesRootDataWithoutAccount(t *testing.T) {
	home := t.TempDir()
	layouttest.WriteFile(t, filepath.Join(home, "yishan.db"), "db")
	layouttest.WriteFile(t, filepath.Join(home, "memory", "PERSONA.md"), "0.27 memory")

	if _, err := migrateHomeLayout(home); err != nil {
		t.Fatal(err)
	}
	if got := layouttest.ReadFile(t, filepath.Join(home, "data", "yishan.db")); got != "db" {
		t.Fatalf("data/yishan.db = %q", got)
	}
	// The 0.27 memory directory is converted into entries, not moved.
	if got := layouttest.ReadFile(t, filepath.Join(home, "memory", "PERSONA.md")); got != "0.27 memory" {
		t.Fatalf("memory/PERSONA.md = %q, want it left in place", got)
	}
}

func TestMigrateHomeLayoutKeepsLeftoversInAccountDir(t *testing.T) {
	home := t.TempDir()
	account := filepath.Join(home, "accounts", "u1")
	layouttest.WriteFile(t, filepath.Join(account, "yishan.db"), "db")
	layouttest.WriteFile(t, filepath.Join(account, "yishan-before-repair.db"), "backup")

	if _, err := migrateHomeLayout(home); err != nil {
		t.Fatal(err)
	}
	if got := layouttest.ReadFile(t, filepath.Join(account, "yishan-before-repair.db")); got != "backup" {
		t.Fatalf("backup = %q, want it left in the account dir", got)
	}
}

func TestMigrateHomeLayoutNeverSplitsDatabaseFiles(t *testing.T) {
	home := t.TempDir()
	account := filepath.Join(home, "accounts", "u1")
	layouttest.WriteFile(t, filepath.Join(account, "yishan.db"), "old db")
	layouttest.WriteFile(t, filepath.Join(account, "yishan.db-wal"), "old wal")
	layouttest.WriteFile(t, filepath.Join(home, "data", "yishan.db"), "current db")

	if _, err := migrateHomeLayout(home); err != nil {
		t.Fatal(err)
	}
	layouttest.AssertMissing(t, filepath.Join(home, "data", "yishan.db-wal"))
	if got := layouttest.ReadFile(t, filepath.Join(account, "yishan.db-wal")); got != "old wal" {
		t.Fatalf("account wal = %q, want it left with its database", got)
	}
}

func TestMigrateHomeLayoutRefusesSeveralAccounts(t *testing.T) {
	home := t.TempDir()
	layouttest.WriteFile(t, filepath.Join(home, "accounts", "u1", "yishan.db"), "one")
	layouttest.WriteFile(t, filepath.Join(home, "accounts", "u2", "yishan.db"), "two")

	_, err := migrateHomeLayout(home)
	if err == nil || !strings.Contains(err.Error(), "2 accounts") {
		t.Fatalf("MigrateHomeLayout error = %v, want the accounts named", err)
	}
	layouttest.AssertMissing(t, filepath.Join(home, "data"))
}

func TestMigrateHomeLayoutKeepsExistingTargets(t *testing.T) {
	home := t.TempDir()
	legacy := legacyProfileDir(home)
	layouttest.WriteFile(t, filepath.Join(legacy, "credential.yaml"), "legacy")
	layouttest.WriteFile(t, filepath.Join(legacy, "daemon.id"), "legacy-id")
	layouttest.WriteFile(t, filepath.Join(home, "cloud", "credential.yaml"), "current")

	if _, err := migrateHomeLayout(home); err != nil {
		t.Fatal(err)
	}
	if got := layouttest.ReadFile(t, filepath.Join(home, "cloud", "credential.yaml")); got != "current" {
		t.Fatalf("credential = %q, want the existing target kept", got)
	}
	if got := layouttest.ReadFile(t, filepath.Join(legacy, "credential.yaml")); got != "legacy" {
		t.Fatalf("legacy credential = %q, want it left in place", got)
	}
	if got := layouttest.ReadFile(t, filepath.Join(home, "daemon.id")); got != "legacy-id" {
		t.Fatalf("daemon.id = %q", got)
	}
}

func TestMigrateHomeLayoutOnCurrentLayout(t *testing.T) {
	home := t.TempDir()
	layouttest.WriteFile(t, filepath.Join(home, "data", "yishan.db"), "db")
	layouttest.WriteFile(t, filepath.Join(home, "cloud", "credential.yaml"), "token")

	moved, err := migrateHomeLayout(home)
	if err != nil || moved {
		t.Fatalf("MigrateHomeLayout = %v, %v; want false, nil", moved, err)
	}
}
