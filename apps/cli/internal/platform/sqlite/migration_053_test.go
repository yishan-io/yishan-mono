package sqlite

import "testing"

func TestMigrate_053DropsConversationPoints(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "053")
	for _, statement := range []string{
		`INSERT INTO conversation_points (id, session_id, workspace_id, title, state, message_id, quote,
			created_at, updated_at) VALUES ('p', 's', 'w', 'Title', 'open', 'm', 'q', 1, 1)`,
		`INSERT INTO conversation_point_chats (session_id, workspace_id, agent) VALUES ('s', 'w', 'ys')`,
		`INSERT INTO preferences (scope, key, value) VALUES ('account', 'points.config', '{"enabled":true}')`,
	} {
		if _, err := database.Exec(statement); err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	assertRow(t, database, `SELECT COUNT(*) FROM sqlite_master
		WHERE name IN ('conversation_points', 'conversation_point_chats')`, "0")
	assertRow(t, database, `SELECT COUNT(*) FROM preferences WHERE key = 'points.config'`, "0")
}
