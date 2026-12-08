package layouts

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
)

// ContextRoot is the context root of one project.
type ContextRoot struct {
	ContextRoot string
	ProjectID   string
}

// ProjectContextRoots lists the context roots of the projects in the
// database of dataDir, once per root: those the workspaces' .my-context
// links point to, then contexts/<projectId> in the home. It skips the roots
// another Yishan home owns.
func ProjectContextRoots(home, dataDir string) ([]ContextRoot, error) {
	if !Exists(filepath.Join(dataDir, "yishan.db")) {
		return nil, nil
	}
	database, err := openForPlan(dataDir)
	if err != nil {
		return nil, err
	}
	defer func() { _ = database.Close() }() // read-only
	pairs, err := queryPairs(database.Query(`SELECT local_path, project_id FROM workspaces
		WHERE COALESCE(local_path, '') <> '' AND COALESCE(project_id, '') <> '' ORDER BY created_at`))
	if err != nil {
		return nil, fmt.Errorf("list workspaces: %w", err)
	}
	projects, err := queryPairs(database.Query(`SELECT '', id FROM projects ORDER BY id`))
	if err != nil {
		return nil, fmt.Errorf("list projects: %w", err)
	}
	pairs = append(pairs, projects...)
	seen := map[string]bool{}
	var roots []ContextRoot
	for _, pair := range pairs {
		root := projectRoot(home, pair[0], pair[1])
		if root == "" || seen[root] || !OwnsContextRoot(home, root) {
			continue
		}
		seen[root] = true
		roots = append(roots, ContextRoot{ContextRoot: root, ProjectID: pair[1]})
	}
	return roots, nil
}

// OwnsContextRoot reports whether the upgrade of home may change the files
// of contextRoot. The default home owns every root, since it writes the
// context links in the user's own clones. Another home, such as a
// development home, owns only the roots inside it: its workspaces can be the
// user's clones, whose .my-context links into the default home.
func OwnsContextRoot(home, contextRoot string) bool {
	if userHome, err := os.UserHomeDir(); err == nil &&
		filepath.Clean(home) == filepath.Join(userHome, config.DirName) {
		return true
	}
	resolvedHome, err := filepath.EvalSymlinks(home) // context roots are resolved paths
	if err != nil {
		resolvedHome = home
	}
	_, inside := RelInside(resolvedHome, contextRoot)
	return inside
}

// resolveContextLink resolves the .my-context of worktree to the context
// root it links, or returns it when it is a directory of its own; "" when
// there is none. It is the layout 1 rule, kept here so the daemon's code can
// change.
func resolveContextLink(worktree string) string {
	link := filepath.Join(worktree, config.ContextDirName())
	if resolved, err := filepath.EvalSymlinks(link); err == nil {
		return resolved
	}
	if info, err := os.Stat(link); err == nil && info.IsDir() {
		return link
	}
	return ""
}

// openForPlan opens the database of dataDir to read it without adding a
// file beside it: a plan changes nothing. A database without its -wal and
// -shm files has everything in the main file, so it opens immutable, which
// creates neither; one with them opens read-only, which uses them.
func openForPlan(dataDir string) (*sql.DB, error) {
	path := filepath.Join(dataDir, "yishan.db")
	if Exists(path+"-wal") && Exists(path+"-shm") {
		return sqlite.OpenReadOnly(dataDir)
	}
	database, err := sql.Open("sqlite", "file:"+path+"?mode=ro&immutable=1")
	if err != nil {
		return nil, fmt.Errorf("open local database read-only: %w", err)
	}
	return database, nil
}

// projectRoot resolves the context root a worktree links, or, without a
// worktree, the project's directory under contexts/; "" when there is none.
func projectRoot(home, worktree, projectID string) string {
	if worktree != "" {
		return resolveContextLink(worktree)
	}
	if !IsPathSegment(projectID) {
		return ""
	}
	root, err := filepath.EvalSymlinks(filepath.Join(home, "contexts", projectID)) // as the links resolve
	if err != nil {
		return ""
	}
	if info, err := os.Stat(root); err != nil || !info.IsDir() {
		return ""
	}
	return root
}

// IsPathSegment reports whether name is one path segment, not "." or "..".
func IsPathSegment(name string) bool {
	return name != "" && name != "." && name != ".." && filepath.Base(name) == name
}

// queryPairs reads rows of two text columns.
func queryPairs(rows *sql.Rows, err error) ([][2]string, error) {
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }() // read-only
	var pairs [][2]string
	for rows.Next() {
		var pair [2]string
		if err := rows.Scan(&pair[0], &pair[1]); err != nil {
			return nil, err
		}
		pairs = append(pairs, pair)
	}
	return pairs, rows.Err()
}
