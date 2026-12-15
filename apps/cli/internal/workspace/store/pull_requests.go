package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/google/uuid"
	"yishan/apps/cli/internal/workspace"
)

// workspacePullRequestColumns are the columns a pull request is read from,
// in scanWorkspacePullRequest order.
const workspacePullRequestColumns = `id, workspace_id, name_with_owner, pr_id, title, url,
	branch, base_branch, state, metadata, source, origin_tab_id, origin_session_id,
	detected_at, resolved_at, untracked_at`

// PullRequests persists workspace PR observations in SQLite.
type PullRequests struct {
	database *sql.DB
}

func NewPullRequests(database *sql.DB) *PullRequests {
	return &PullRequests{database: database}
}

// UpsertPR creates or refreshes a workspace's pull request. An agent's pull
// request records its source and origin; a later read without them keeps
// what is recorded.
func (store *PullRequests) UpsertPR(
	ctx context.Context, workspaceID string, pr *workspace.PullRequest,
) error {
	source := pr.Source
	if source == "" {
		source = workspace.PullRequestSourceBranch
	}
	_, err := store.database.ExecContext(
		ctx,
		`INSERT INTO workspace_pull_requests (id, workspace_id, name_with_owner, pr_id, title, url,
		branch, base_branch, state, metadata, source, origin_tab_id, origin_session_id, detected_at, resolved_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(workspace_id, name_with_owner, pr_id) DO UPDATE SET title = excluded.title,
		url = excluded.url, branch = excluded.branch, base_branch = excluded.base_branch,
		state = excluded.state, metadata = excluded.metadata, detected_at = excluded.detected_at,
		resolved_at = excluded.resolved_at,
		source = CASE WHEN excluded.source = 'branch' THEN source ELSE excluded.source END,
		origin_tab_id = COALESCE(excluded.origin_tab_id, origin_tab_id),
		origin_session_id = COALESCE(excluded.origin_session_id, origin_session_id),
		untracked_at = NULL, updated_at = datetime('now')`,
		uuid.NewString(), workspaceID, pr.NameWithOwner, strconv.Itoa(pr.Number),
		optionalString(pr.Title), optionalString(pr.URL), optionalString(pr.Branch), optionalString(pr.BaseBranch),
		prState(pr), optionalString(marshalPRMetadata(pr)), string(source),
		optionalString(pr.OriginTabID), optionalString(pr.OriginSessionID), prDetectedAt(pr), prResolvedAt(pr),
	)
	if err != nil {
		return fmt.Errorf("upsert workspace pull request: %w", err)
	}
	return nil
}

// ListPRsByWorkspace returns persisted pull requests for workspaceID.
func (store *PullRequests) ListPRsByWorkspace(
	ctx context.Context,
	workspaceID string,
) ([]workspace.PullRequestHistory, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT `+workspacePullRequestColumns+`
		FROM workspace_pull_requests WHERE workspace_id = ? ORDER BY detected_at DESC, id`, workspaceID)
	if err != nil {
		return nil, fmt.Errorf("list workspace pull requests: %w", err)
	}
	defer rows.Close()
	return scanWorkspacePullRequests(rows)
}

// WorkspacesOfPR returns the ids of the workspaces a pull request of
// nameWithOwner was recorded for, whatever the case of the repository's name.
func (store *PullRequests) WorkspacesOfPR(
	ctx context.Context, nameWithOwner string, number int,
) ([]string, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT DISTINCT workspace_id FROM workspace_pull_requests
		WHERE name_with_owner = ? COLLATE NOCASE AND pr_id = ?`, nameWithOwner, strconv.Itoa(number))
	if err != nil {
		return nil, fmt.Errorf("find the workspaces of a pull request: %w", err)
	}
	defer rows.Close()
	workspaceIDs := make([]string, 0)
	for rows.Next() {
		var workspaceID string
		if err := rows.Scan(&workspaceID); err != nil {
			return nil, fmt.Errorf("scan the workspace of a pull request: %w", err)
		}
		workspaceIDs = append(workspaceIDs, workspaceID)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate the workspaces of a pull request: %w", err)
	}
	return workspaceIDs, nil
}

// ResolvePR records that a pull request is no longer active.
func (store *PullRequests) ResolvePR(
	ctx context.Context, workspaceID string, nameWithOwner string, pullRequestID string,
) error {
	result, err := store.database.ExecContext(ctx, `UPDATE workspace_pull_requests
		SET resolved_at = datetime('now'), updated_at = datetime('now')
		WHERE workspace_id = ? AND name_with_owner = ? AND pr_id = ?`,
		workspaceID, nameWithOwner, pullRequestID)
	if err != nil {
		return fmt.Errorf("resolve workspace pull request: %w", err)
	}
	return requirePullRequestUpdated(workspaceID, nameWithOwner, pullRequestID, result)
}

func scanWorkspacePullRequests(rows *sql.Rows) ([]workspace.PullRequestHistory, error) {
	pullRequests := make([]workspace.PullRequestHistory, 0)
	for rows.Next() {
		pullRequest, err := scanWorkspacePullRequest(rows)
		if err != nil {
			return nil, fmt.Errorf("scan workspace pull request: %w", err)
		}
		pullRequests = append(pullRequests, pullRequest)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate workspace pull requests: %w", err)
	}
	return pullRequests, nil
}

func scanWorkspacePullRequest(scanner interface{ Scan(...any) error }) (workspace.PullRequestHistory, error) {
	var pullRequest workspace.PullRequestHistory
	err := scanner.Scan(&pullRequest.ID, &pullRequest.WorkspaceID, &pullRequest.NameWithOwner,
		&pullRequest.PRID, &pullRequest.Title, &pullRequest.URL, &pullRequest.Branch,
		&pullRequest.BaseBranch, &pullRequest.State, &pullRequest.Metadata, &pullRequest.Source,
		&pullRequest.OriginTabID, &pullRequest.OriginSessionID, &pullRequest.DetectedAt,
		&pullRequest.ResolvedAt, &pullRequest.UntrackedAt)
	if err != nil {
		return workspace.PullRequestHistory{}, err
	}
	return pullRequest, nil
}

func requirePullRequestUpdated(
	workspaceID string, nameWithOwner string, pullRequestID string, result sql.Result,
) error {
	updated, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("read affected pull request rows: %w", err)
	}
	if updated == 0 {
		return fmt.Errorf("pull request %s#%s for workspace %q not found", nameWithOwner, pullRequestID, workspaceID)
	}
	return nil
}

func marshalPRMetadata(pullRequest *workspace.PullRequest) string {
	metadata, err := json.Marshal(pullRequest)
	if err != nil {
		return ""
	}
	return string(metadata)
}

func optionalString(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

func prState(pullRequest *workspace.PullRequest) string {
	if pullRequest.Status == "review" || pullRequest.Status == "draft" {
		return "open"
	}
	return pullRequest.Status
}

func prDetectedAt(pullRequest *workspace.PullRequest) string {
	if pullRequest.UpdatedAt != "" {
		return pullRequest.UpdatedAt
	}
	return time.Now().UTC().Format(time.RFC3339Nano)
}

func prResolvedAt(pullRequest *workspace.PullRequest) *string {
	if pullRequest.Status != "merged" && pullRequest.Status != "closed" {
		return nil
	}
	resolvedAt := time.Now().UTC().Format(time.RFC3339Nano)
	return &resolvedAt
}

// StateInProject returns the state of the pull request with number recorded
// for a workspace of projectID, the latest detection first; false when none
// was recorded.
func (store *PullRequests) StateInProject(ctx context.Context, projectID string, number int) (string, bool, error) {
	var state string
	err := store.database.QueryRowContext(ctx, `SELECT p.state FROM workspace_pull_requests p
		JOIN workspaces w ON w.id = p.workspace_id WHERE w.project_id = ? AND p.pr_id = ?
		ORDER BY p.detected_at DESC LIMIT 1`, projectID, strconv.Itoa(number)).Scan(&state)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("read the state of a pull request: %w", err)
	}
	return state, true, nil
}
