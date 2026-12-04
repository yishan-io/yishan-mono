package index

import (
	"fmt"
	"strings"
)

const (
	defaultSearchLimit = 20
	maxSearchLimit     = 100
)

const (
	// SourceDoc identifies a document under a context directory.
	SourceDoc = "doc"
	// SourceEntry identifies a memory entry file.
	SourceEntry = "entry"
	// SourceTaskContext identifies Local Task Context document results.
	SourceTaskContext = "task_context"
)

// Entry scopes as stored in the scope column.
const (
	ScopeUser    = "user"
	ScopeOrg     = "org"
	ScopeProject = "project"
)

// SearchResult is one search hit returned by SearchMemory.
type SearchResult struct {
	Path         string  `json:"path"`
	Snippet      string  `json:"snippet"`
	Score        float64 `json:"score"`
	Source       string  `json:"source"`
	Scope        string  `json:"scope,omitempty"`
	Slug         string  `json:"slug,omitempty"`
	Title        string  `json:"title,omitempty"`
	Status       string  `json:"status,omitempty"`
	ProjectID    string  `json:"projectId,omitempty"`
	OrgID        string  `json:"orgId,omitempty"`
	TaskID       string  `json:"taskId,omitempty"`
	TaskTitle    string  `json:"taskTitle,omitempty"`
	DocumentType string  `json:"documentType,omitempty"`
}

// SearchInput filters a search. An empty ProjectID does not restrict
// projects. Org entries are restricted to OrgID; with a ProjectID and no
// OrgID there are none, so a session never sees another org's entries, and
// with neither every org's entries match. ExcludeUser leaves out user-scope
// entries (a remote host session), and superseded entries are left out
// unless asked for.
type SearchInput struct {
	Query             string
	ProjectID         string
	OrgID             string
	ExcludeUser       bool
	IncludeSuperseded bool
	Limit             int
}

func (db *DB) SearchMemory(input SearchInput) ([]SearchResult, error) {
	limit := input.Limit
	if limit <= 0 || limit > maxSearchLimit {
		limit = defaultSearchLimit
	}
	where, args := searchFilter(input)
	stmt := `SELECT m.path, snippet(memory_fts, 2, '<mark>', '</mark>', '...', 40), rank, m.source, m.scope,
		m.slug, m.title, m.status, m.project_id, m.org_id, m.task_id, m.task_title, m.document_type
		FROM memory_fts JOIN memory_files m ON memory_fts.rowid = m.id
		WHERE memory_fts MATCH ? AND ` + where + ` ORDER BY rank LIMIT ?`
	args = append([]any{escapeFTS5(input.Query)}, append(args, limit)...)

	db.mu.RLock()
	defer db.mu.RUnlock()
	rows, err := db.conn.Query(stmt, args...)
	if err != nil {
		return nil, fmt.Errorf("fts5 search: %w", err)
	}
	defer rows.Close()
	var results []SearchResult
	for rows.Next() {
		var r SearchResult
		if err := rows.Scan(&r.Path, &r.Snippet, &r.Score, &r.Source, &r.Scope, &r.Slug, &r.Title, &r.Status,
			&r.ProjectID, &r.OrgID, &r.TaskID, &r.TaskTitle, &r.DocumentType); err != nil {
			return nil, err
		}
		results = append(results, r)
	}
	return results, rows.Err()
}

// searchFilter builds the scope filter: user entries, org entries of the
// org, and project rows (documents, task documents, project entries).
func searchFilter(input SearchInput) (string, []any) {
	var args []any
	userClause := `m.scope = 'user'`
	if input.ExcludeUser {
		userClause = `0`
	}
	orgClause := `m.scope = 'org'`
	switch {
	case input.OrgID != "":
		orgClause += ` AND m.org_id = ?`
		args = append(args, input.OrgID)
	case input.ProjectID != "":
		orgClause = `0`
	}
	projectClause := `m.scope NOT IN ('user', 'org')`
	if input.ProjectID != "" {
		projectClause += ` AND m.project_id = ?`
		args = append(args, input.ProjectID)
	}
	where := `((` + userClause + `) OR (` + orgClause + `) OR (` + projectClause + `))`
	if !input.IncludeSuperseded {
		where += ` AND m.status != 'superseded'`
	}
	return where, args
}

// escapeFTS5 converts a user query into an FTS5 MATCH expression.
// Each whitespace-separated token is individually quoted and OR-joined so that
// "permission deadlock" matches any document containing either word, not only
// documents where both words appear adjacently (phrase match).
func escapeFTS5(query string) string {
	tokens := strings.Fields(query)
	if len(tokens) == 0 {
		return `""`
	}
	parts := make([]string, len(tokens))
	for i, tok := range tokens {
		parts[i] = `"` + strings.ReplaceAll(tok, `"`, `""`) + `"`
	}
	return strings.Join(parts, " OR ")
}
