package store

import (
	"context"
	"fmt"

	"yishan/apps/cli/internal/analytics"
)

// projectsWithUsageQuery lists the projects of usage rows; unattributed
// usage has none to offer.
const projectsWithUsageQuery = `SELECT DISTINCT u.project_id FROM token_usage_hourly u
	WHERE %s AND u.project_id NOT IN ('', 'unknown') ORDER BY u.project_id`

// ListProjectsWithUsage returns the projects with usage in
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
