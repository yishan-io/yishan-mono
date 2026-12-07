package store

import (
	"context"
	"database/sql"
	"encoding/json"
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

// UpsertPR creates or refreshes a pull request observed on a workspace's
// branch. A row that already exists keeps its source, origin and untracked_at:
// a pull request an agent registered stays the agent's, and one the user
// stopped tracking stays untracked.
func (store *PullRequests) UpsertPR(
	ctx context.Context, workspaceID string, pr *workspace.PullRequest,
) error {
	_, err := store.database.ExecContext(
		ctx,
		`INSERT INTO workspace_pull_requests (id, workspace_id, name_with_owner, pr_id, title, url,
		branch, base_branch, state, metadata, source, detected_at, resolved_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(workspace_id, name_with_owner, pr_id) DO UPDATE SET title = excluded.title,
		url = excluded.url, branch = excluded.branch, base_branch = excluded.base_branch,
		state = excluded.state, metadata = excluded.metadata, detected_at = excluded.detected_at,
		resolved_at = excluded.resolved_at, updated_at = datetime('now')`,
		uuid.NewString(),
		workspaceID,
		pr.NameWithOwner,
		strconv.Itoa(pr.Number),
		optionalString(pr.Title),
		optionalString(pr.URL),
		optionalString(pr.Branch),
		optionalString(pr.BaseBranch),
		prState(pr),
		optionalString(marshalPRMetadata(pr)),
		string(workspace.PullRequestSourceBranch),
		prDetectedAt(pr),
		prResolvedAt(pr),
	)
	if err != nil {
		return fmt.Errorf("upsert workspace pull request: %w", err)
	}
	return nil
}

// TrackPR creates or refreshes a pull request an agent or the user
// registered, and marks it tracked again if it was untracked. A row observed
// on the workspace's branch takes the registration's source and origin; one
// already registered keeps its own.
func (store *PullRequests) TrackPR(
	ctx context.Context, workspaceID string, entry workspace.TrackedPullRequest,
) error {
	pr := &entry.PullRequest
	_, err := store.database.ExecContext(
		ctx,
		`INSERT INTO workspace_pull_requests (id, workspace_id, name_with_owner, pr_id, title, url,
		branch, base_branch, state, metadata, source, origin_tab_id, origin_session_id, detected_at, resolved_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(workspace_id, name_with_owner, pr_id) DO UPDATE SET title = excluded.title,
		url = excluded.url, branch = excluded.branch, base_branch = excluded.base_branch,
		state = excluded.state, metadata = excluded.metadata, resolved_at = excluded.resolved_at,
		source = CASE WHEN source = 'branch' THEN excluded.source ELSE source END,
		origin_tab_id = CASE WHEN source = 'branch' THEN excluded.origin_tab_id ELSE origin_tab_id END,
		origin_session_id = CASE WHEN source = 'branch' THEN excluded.origin_session_id ELSE origin_session_id END,
		untracked_at = NULL, updated_at = datetime('now')`,
		uuid.NewString(), workspaceID, pr.NameWithOwner, strconv.Itoa(pr.Number),
		optionalString(pr.Title), optionalString(pr.URL), optionalString(pr.Branch), optionalString(pr.BaseBranch),
		prState(pr), optionalString(marshalPRMetadata(pr)), string(entry.Source),
		optionalString(entry.OriginTabID), optionalString(entry.OriginSessionID), prDetectedAt(pr), prResolvedAt(pr),
	)
	if err != nil {
		return fmt.Errorf("track workspace pull request: %w", err)
	}
	return nil
}

// UntrackPR records that a registered pull request is no longer tracked.
func (store *PullRequests) UntrackPR(
	ctx context.Context, workspaceID string, nameWithOwner string, number int,
) error {
	pullRequestID := strconv.Itoa(number)
	result, err := store.database.ExecContext(ctx, `UPDATE workspace_pull_requests
		SET untracked_at = datetime('now'), updated_at = datetime('now')
		WHERE workspace_id = ? AND name_with_owner = ? COLLATE NOCASE AND pr_id = ?`,
		workspaceID, nameWithOwner, pullRequestID)
	if err != nil {
		return fmt.Errorf("untrack workspace pull request: %w", err)
	}
	return requirePullRequestUpdated(workspaceID, nameWithOwner, pullRequestID, result)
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
