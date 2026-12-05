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

// workspacePullRequestColumns are the columns a pull request is read from;
// the organization_id column of older versions is written empty.
const workspacePullRequestColumns = `id, workspace_id, pr_id, title, url,
	branch, base_branch, state, metadata, detected_at, resolved_at, created_at, updated_at`

// PullRequests persists workspace PR observations in SQLite.
type PullRequests struct {
	database *sql.DB
}

func NewPullRequests(database *sql.DB) *PullRequests {
	return &PullRequests{database: database}
}

// UpsertPR creates or refreshes a pull request observed for a workspace.
func (store *PullRequests) UpsertPR(
	ctx context.Context, workspaceID string, pr *workspace.PullRequest,
) error {
	_, err := store.database.ExecContext(
		ctx,
		`INSERT INTO workspace_pull_requests (organization_id, `+workspacePullRequestColumns+`)
		VALUES ('', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
		ON CONFLICT(workspace_id, pr_id) DO UPDATE SET title = excluded.title, url = excluded.url,
		branch = excluded.branch, base_branch = excluded.base_branch, state = excluded.state,
		metadata = excluded.metadata, detected_at = excluded.detected_at, resolved_at = excluded.resolved_at,
		updated_at = datetime('now')`,
		uuid.NewString(),
		workspaceID,
		strconv.Itoa(pr.Number),
		optionalString(pr.Title),
		optionalString(pr.URL),
		optionalString(pr.Branch),
		optionalString(
			pr.BaseBranch,
		),
		prState(pr),
		optionalString(marshalPRMetadata(pr)),
		prDetectedAt(pr),
		prResolvedAt(pr),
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

// ResolvePR records that a pull request is no longer active.
func (store *PullRequests) ResolvePR(ctx context.Context, workspaceID string, pullRequestID string) error {
	result, err := store.database.ExecContext(ctx, `UPDATE workspace_pull_requests
		SET resolved_at = datetime('now'), updated_at = datetime('now') WHERE workspace_id = ? AND pr_id = ?`,
		workspaceID, pullRequestID)
	if err != nil {
		return fmt.Errorf("resolve workspace pull request: %w", err)
	}
	return requirePullRequestUpdated(workspaceID, pullRequestID, result)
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
	var createdAt, updatedAt string
	err := scanner.Scan(&pullRequest.ID, &pullRequest.WorkspaceID,
		&pullRequest.PRID, &pullRequest.Title, &pullRequest.URL, &pullRequest.Branch,
		&pullRequest.BaseBranch, &pullRequest.State, &pullRequest.Metadata, &pullRequest.DetectedAt,
		&pullRequest.ResolvedAt, &createdAt, &updatedAt)
	if err != nil {
		return workspace.PullRequestHistory{}, err
	}
	return pullRequest, nil
}

func requirePullRequestUpdated(workspaceID string, pullRequestID string, result sql.Result) error {
	updated, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("read affected pull request rows: %w", err)
	}
	if updated == 0 {
		return fmt.Errorf("pull request %q for workspace %q not found", pullRequestID, workspaceID)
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
