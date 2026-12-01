package localtask

import (
	"context"
	"fmt"
	"slices"
)

func requireIdentifier(identifier string, field string) (string, error) {
	if identifier == "" {
		return "", fmt.Errorf("%s is required: %w", field, ErrInvalidTask)
	}
	return identifier, nil
}

const maxStatusFilters = 4

func taskFilter(req ListParams) TaskFilter {
	filter := TaskFilter{ProjectID: req.ProjectID, Statuses: uniqueStatuses(req.Status), Priority: req.Priority}
	if req.WorkspaceID != nil {
		filter.WorkspaceID = req.WorkspaceID
	}
	filter.Tags = req.Tags
	filter.TagIDs = req.TagIDs
	return filter
}

// uniqueStatuses drops repeated statuses; an empty (non-nil) list stays empty
// so validation can reject it.
func uniqueStatuses(statuses []Status) []Status {
	if statuses == nil {
		return nil
	}
	unique := make([]Status, 0, len(statuses))
	for _, status := range statuses {
		if !slices.Contains(unique, status) {
			unique = append(unique, status)
		}
	}
	return unique
}

// validateFilter validates a filter and rewrites its Tags into normalized tag keys.
func (s *Service) validateFilter(ctx context.Context, filter *TaskFilter) error {
	tags, err := NormalizeTags(filter.Tags)
	if err != nil {
		return err
	}
	keys := make([]string, 0, len(tags))
	for _, tag := range tags {
		key, err := NormalizeTagKey(tag)
		if err != nil {
			return err
		}
		keys = append(keys, key)
	}
	filter.Tags = keys
	if err := ValidateTagIDs(filter.TagIDs); err != nil {
		return err
	}
	if err := s.requireKnownTagIDs(ctx, filter.TagIDs); err != nil {
		return err
	}
	if filter.Statuses != nil && (len(filter.Statuses) == 0 || len(filter.Statuses) > maxStatusFilters) {
		return fmt.Errorf("status must list 1 to %d statuses: %w", maxStatusFilters, ErrInvalidTask)
	}
	for _, status := range filter.Statuses {
		if !isValidStatus(status) {
			return fmt.Errorf("invalid status: %w", ErrInvalidTask)
		}
	}
	if filter.Priority != nil && !isValidPriority(*filter.Priority) {
		return fmt.Errorf("invalid priority: %w", ErrInvalidTask)
	}
	if filter.WorkspaceID == nil {
		return nil
	}
	workspaceID, err := requireIdentifier(*filter.WorkspaceID, "workspaceId")
	if err != nil {
		return err
	}
	return s.requireLocalWorkspace(ctx, workspaceID)
}

func (s *Service) requireKnownTagIDs(ctx context.Context, tagIDs []string) error {
	if len(tagIDs) == 0 {
		return nil
	}
	tags, err := s.deps.Repository.ListTags(ctx)
	if err != nil {
		return err
	}
	knownTagIDs := make(map[string]struct{}, len(tags))
	for _, tag := range tags {
		knownTagIDs[tag.ID] = struct{}{}
	}
	for _, tagID := range tagIDs {
		if _, exists := knownTagIDs[tagID]; !exists {
			return ErrTagNotFound
		}
	}
	return nil
}
