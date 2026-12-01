package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"testing"

	"yishan/apps/cli/internal/preferences"
	preferencestore "yishan/apps/cli/internal/preferences/store"
)

func TestMigrate_023PreservesPreferenceBytes(t *testing.T) {
	database := openPreferenceMigrationDatabase(t)
	mappings := map[string]string{
		"project_list_preferences:":    "project.navigator",
		"project_filter_preferences:":  "project.filter",
		"task_hub_filter_preferences:": "task.filter",
	}
	for prefix := range mappings {
		if err := setMetadataKey(
			context.Background(),
			database,
			prefix+"org:opaque",
			"  {malformed legacy bytes}  ",
		); err != nil {
			t.Fatal(err)
		}
	}
	if err := setMetadataKey(context.Background(), database, "unrelated", "untouched"); err != nil {
		t.Fatal(err)
	}
	// Through 027 only: 028 moves the project filter onto the projects table.
	applyMigrationsBefore(t, database, "028")
	applyMigrationsBefore(t, database, "028")
	for prefix, key := range mappings {
		var stored string
		err := database.QueryRow(`SELECT value FROM preferences WHERE scope=? AND key=?`, "org:opaque", key).
			Scan(&stored)
		if err != nil || stored != "  {malformed legacy bytes}  " {
			t.Fatalf("migrated = %q, %v", stored, err)
		}
		// 027 drops the copied legacy rows once the preferences table holds them.
		if _, found, err := getMetadataKey(context.Background(), database, prefix+"org:opaque"); err != nil || found {
			t.Fatalf("legacy row %q found=%t err=%v, want removed", prefix, found, err)
		}
	}
	legacy, found, err := getMetadataKey(context.Background(), database, "unrelated")
	if err != nil || !found || legacy != "untouched" {
		t.Fatalf("unrelated = %q, %v", legacy, err)
	}
}

func openPreferenceMigrationDatabase(t *testing.T) *sql.DB {
	t.Helper()
	database := openMigrationTestDatabase(t)
	if _, err := database.Exec(
		`CREATE TABLE _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`,
	); err != nil {
		t.Fatal(err)
	}
	names, err := migrationNames()
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range names {
		if name < "023" {
			if err := applyMigration(database, name); err != nil {
				t.Fatal(err)
			}
		}
	}
	return database
}

func TestPreferenceStore_MigratedValueSerialization(t *testing.T) {
	for _, raw := range []string{`{malformed}`, ``, `  `, ` null `} {
		t.Run(fmt.Sprintf("value=%q", raw), func(t *testing.T) {
			database := openPreferenceMigrationDatabase(t)
			ctx := context.Background()
			if err := setMetadataKey(ctx, database, "project_list_preferences:scope", raw); err != nil {
				t.Fatal(err)
			}
			if err := Migrate(database); err != nil {
				t.Fatal(err)
			}
			prefs := preferencestore.NewPreferences(database)
			for _, initialize := range []bool{false, true} {
				var result preferences.Preference
				var err error
				if initialize {
					result, err = prefs.Set(ctx, "scope", "project.navigator", json.RawMessage(`123`), true)
				} else {
					result, err = prefs.Get(ctx, "scope", "project.navigator")
				}
				assertMigratedPreferenceResult(t, raw, result, err)
			}
			var stored string
			if err := database.QueryRow(`SELECT value FROM preferences WHERE scope=? AND `+
				`key=?`, "scope", "project.navigator").
				Scan(&stored); err != nil ||
				stored != raw {
				t.Fatalf("stored bytes changed: %q, %v", stored, err)
			}
			if _, err := prefs.Set(ctx, "scope", "project.navigator", json.RawMessage(`true`), false); err != nil {
				t.Fatalf("replace corrupt value: %v", err)
			}
		})
	}
}

func assertMigratedPreferenceResult(t *testing.T, raw string, result preferences.Preference, err error) {
	t.Helper()
	if !json.Valid([]byte(raw)) {
		if !errors.Is(err, preferencestore.ErrInvalidStored) || result.Found || result.Value != nil {
			t.Fatalf("corrupt value returned as success: %+v, %v", result, err)
		}
		return
	}
	if err != nil || !result.Found || string(result.Value) != raw {
		t.Fatalf("valid value changed: %+v, %v", result, err)
	}
	encoded, err := json.Marshal(result)
	if err != nil || string(encoded) != `{"found":true,"value":null}` {
		t.Fatalf("serialized result = %s, %v", encoded, err)
	}
}
