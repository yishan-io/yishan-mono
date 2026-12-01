package transcript

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

func (r *Reader) readOpenCodeSession(workspacePath string) (*Session, error) {
	dataDir, err := resolveOpenCodeDataDir()
	if err != nil {
		return nil, err
	}

	dbPaths, err := listFilesByMtime(dataDir, func(name string) bool {
		return strings.HasPrefix(name, "opencode") && strings.HasSuffix(name, ".db")
	})
	if err != nil || len(dbPaths) == 0 {
		return nil, fmt.Errorf("no opencode databases found in %s", dataDir)
	}

	// Try newest DBs first; stop at first one that has messages for this workspace.
	for i := len(dbPaths) - 1; i >= 0; i-- {
		session, err := readOpenCodeMessages(dbPaths[i], workspacePath)
		if err != nil {
			continue
		}
		if session == nil || len(session.Messages) == 0 {
			continue
		}
		return session, nil
	}

	return nil, fmt.Errorf("no opencode session found for workspace %s", workspacePath)
}

func resolveOpenCodeDataDir() (string, error) {
	if envDBPath := strings.TrimSpace(os.Getenv("OPENCODE_DB")); envDBPath != "" {
		return filepath.Dir(envDBPath), nil
	}
	if xdgDataHome := strings.TrimSpace(os.Getenv("XDG_DATA_HOME")); xdgDataHome != "" {
		return filepath.Join(xdgDataHome, "opencode"), nil
	}
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("resolve user home dir: %w", err)
	}
	return filepath.Join(homeDir, ".local", "share", "opencode"), nil
}

// listFilesByMtime returns files in dir that pass the name filter,
// sorted by modification time ascending (oldest first).
func listFilesByMtime(dir string, nameFilter func(string) bool) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("read dir %s: %w", dir, err)
	}

	type fileInfo struct {
		path  string
		mtime time.Time
	}
	var files []fileInfo
	for _, entry := range entries {
		if entry.IsDir() || !nameFilter(entry.Name()) {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue
		}
		files = append(files, fileInfo{
			path:  filepath.Join(dir, entry.Name()),
			mtime: info.ModTime(),
		})
	}
	sort.Slice(files, func(i, j int) bool {
		return files[i].mtime.Before(files[j].mtime)
	})
	paths := make([]string, len(files))
	for i, f := range files {
		paths[i] = f.path
	}
	return paths, nil
}

func readOpenCodeMessages(dbPath string, workspacePath string) (*Session, error) {
	conn, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open opencode db %s: %w", dbPath, err)
	}
	defer conn.Close()
	conn.SetMaxOpenConns(1)

	sessionID, err := findLatestOpenCodeSessionID(conn, workspacePath)
	if err != nil {
		return nil, err
	}
	if sessionID == "" {
		return nil, nil
	}

	rows, err := conn.QueryContext(context.Background(), `SELECT m.data, p.data, m.time_created
		FROM message m
		JOIN part p ON p.message_id = m.id
		WHERE m.session_id = ?
		  AND p.session_id = m.session_id
		ORDER BY m.time_created ASC, p.id ASC
		LIMIT 200`, sessionID)
	if err != nil {
		return nil, fmt.Errorf("query opencode messages: %w", err)
	}
	defer rows.Close()

	var messages []Message
	for rows.Next() {
		var messageDataJSON, partDataJSON string
		var timeCreated int64
		if err := rows.Scan(&messageDataJSON, &partDataJSON, &timeCreated); err != nil {
			continue
		}
		content := extractOpenCodePartText(partDataJSON)
		if content == "" {
			continue
		}
		role := extractOpenCodeRole(messageDataJSON)
		if role == "unknown" {
			continue
		}
		messages = append(messages, Message{
			Role:      role,
			Content:   content,
			Timestamp: time.UnixMilli(timeCreated),
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return &Session{SessionID: sessionID, Messages: messages}, nil
}

func findLatestOpenCodeSessionID(conn *sql.DB, workspacePath string) (string, error) {
	query := `SELECT id
		FROM session
		ORDER BY time_created DESC
		LIMIT 1`
	args := []any{}
	if workspacePath != "" {
		query = `SELECT id
			FROM session
			WHERE directory = ? OR directory LIKE ?
			ORDER BY time_created DESC
			LIMIT 1`
		args = append(args, workspacePath, workspacePath+"/%")
	}

	var sessionID string
	err := conn.QueryRowContext(context.Background(), query, args...).Scan(&sessionID)
	if err == nil {
		return sessionID, nil
	}
	if err == sql.ErrNoRows {
		return "", nil
	}
	return "", fmt.Errorf("query latest opencode session: %w", err)
}

func extractOpenCodeRole(dataJSON string) string {
	var parsed struct {
		Role string `json:"role"`
	}
	if err := json.Unmarshal([]byte(dataJSON), &parsed); err != nil {
		return "unknown"
	}
	switch strings.ToLower(parsed.Role) {
	case "user", "assistant":
		return strings.ToLower(parsed.Role)
	default:
		return "unknown"
	}
}

func extractOpenCodePartText(dataJSON string) string {
	var parsed struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if err := json.Unmarshal([]byte(dataJSON), &parsed); err != nil {
		return ""
	}
	if parsed.Type != "text" {
		return ""
	}
	return strings.TrimSpace(parsed.Text)
}

// readOpenCodeSessionsForDate returns all sessions recorded on the given UTC date
// from the single opencode SQLite database. Each session is returned as a separate
// *Session so the caller can process them independently.
func (r *Reader) readOpenCodeSessionsForDate(date time.Time) ([]*Session, error) {
	dataDir, err := resolveOpenCodeDataDir()
	if err != nil {
		return nil, err
	}

	dbPaths, err := listFilesByMtime(dataDir, func(name string) bool {
		return strings.HasPrefix(name, "opencode") && strings.HasSuffix(name, ".db")
	})
	if err != nil || len(dbPaths) == 0 {
		return nil, fmt.Errorf("no opencode databases found in %s", dataDir)
	}

	// opencode uses a single DB — use the newest one.
	dbPath := dbPaths[len(dbPaths)-1]
	conn, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open opencode db %s: %w", dbPath, err)
	}
	defer conn.Close()
	conn.SetMaxOpenConns(1)

	startMs, endMs := dayBoundsMs(date)

	// Collect session IDs in a first pass and close the rows before querying
	// messages. SQLite with MaxOpenConns(1) does not support two concurrent
	// active result sets on the same connection.
	sessionIDs, err := queryOpenCodeSessionIDsForDate(conn, startMs, endMs)
	if err != nil {
		return nil, err
	}

	var results []*Session
	for _, sid := range sessionIDs {
		msgs, err := readOpenCodeMessagesForSession(conn, sid)
		if err != nil || len(msgs.Messages) == 0 {
			continue
		}
		if isSummarizeJobSession(msgs) {
			continue
		}
		results = append(results, msgs)
	}
	return results, nil
}

// queryOpenCodeSessionIDsForDate fetches session IDs within [startMs, endMs]
// and returns them fully materialized so the caller can reuse the connection.
func queryOpenCodeSessionIDsForDate(conn *sql.DB, startMs, endMs int64) ([]string, error) {
	rows, err := conn.QueryContext(context.Background(),
		`SELECT id FROM session WHERE time_created BETWEEN ? AND ? ORDER BY time_created ASC`,
		startMs, endMs)
	if err != nil {
		return nil, fmt.Errorf("query opencode sessions for date: %w", err)
	}
	defer rows.Close()

	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			continue
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// readOpenCodeMessagesForSession reads all text messages for a specific session ID.
func readOpenCodeMessagesForSession(conn *sql.DB, sessionID string) (*Session, error) {
	rows, err := conn.QueryContext(context.Background(), `SELECT m.data, p.data, m.time_created
		FROM message m
		JOIN part p ON p.message_id = m.id
		WHERE m.session_id = ?
		  AND p.session_id = m.session_id
		ORDER BY m.time_created ASC, p.id ASC
		LIMIT 200`, sessionID)
	if err != nil {
		return nil, fmt.Errorf("query messages for session %s: %w", sessionID, err)
	}
	defer rows.Close()

	var messages []Message
	for rows.Next() {
		var messageDataJSON, partDataJSON string
		var timeCreated int64
		if err := rows.Scan(&messageDataJSON, &partDataJSON, &timeCreated); err != nil {
			continue
		}
		content := extractOpenCodePartText(partDataJSON)
		if content == "" {
			continue
		}
		role := extractOpenCodeRole(messageDataJSON)
		if role == "unknown" {
			continue
		}
		messages = append(messages, Message{
			Role:      role,
			Content:   content,
			Timestamp: time.UnixMilli(timeCreated),
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return &Session{SessionID: sessionID, Messages: messages}, nil
}
