package store

import (
	"context"
	"fmt"

	"yishan/apps/cli/internal/analytics"
)

// projectsWithUsageQuery maps each usage row to its picker ID: a local
// folder's workspace ID, else the row's project ID. Folder usage carries no
// real project ID, and unattributed usage has none to offer.
const projectsWithUsageQuery = `SELECT DISTINCT
	CASE WHEN w.kind = 'folder' THEN w.id ELSE u.project_id END AS scope_id
	FROM token_usage_hourly u LEFT JOIN workspaces w ON w.id = u.workspace_id
	WHERE %s AND scope_id NOT IN ('', 'unknown') ORDER BY scope_id`

// ListProjectsWithUsage returns the projects and local folders with usage in
// the filter's range. The filter's ProjectID is not applied.
func (s *Analytics) ListProjectsWithUsage(
	ctx context.Context,
	filter analytics.OverviewFilter,
) (analytics.OverviewProjectsResult, error) {
	filter.ProjectID = ""
	where, args := usageWhere(filter, "u.")
	rows, err := s.database.QueryContext(ctx, fmt.Sprintf(projectsWithUsageQuery, where), args...)
	if err != nil {
		return analytics.OverviewProjectsResult{}, fmt.Errorf("query projects with usage: %w", err)
	}
	defer rows.Close()
	result := analytics.OverviewProjectsResult{ProjectIDs: []string{}}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return analytics.OverviewProjectsResult{}, fmt.Errorf("scan project with usage: %w", err)
		}
		result.ProjectIDs = append(result.ProjectIDs, id)
	}
	if err := rows.Err(); err != nil {
		return analytics.OverviewProjectsResult{}, fmt.Errorf("iterate projects with usage: %w", err)
	}
	return result, nil
}
