package localtask

import (
	"context"
	"fmt"
	"strings"
)

func requireIdentifier(identifier string, field string) (string, error) {
	identifier = strings.TrimSpace(identifier)
	if identifier == "" {
		return "", fmt.Errorf("%s is required: %w", field, ErrInvalidTask)
	}
	return identifier, nil
}

func taskFilter(req LocalTaskListParams) TaskFilter {
	filter := TaskFilter{
		ProjectID: req.ProjectID, Status: req.Status, Statuses: req.Statuses, Priority: req.Priority,
	}
	if req.WorkspaceID != nil {
		workspaceID := strings.TrimSpace(*req.WorkspaceID)
		filter.WorkspaceID = &workspaceID
	}
	filter.Tags = req.Tags
	filter.TagIDs = req.TagIDs
	return filter
}

func (s *Service) validateFilter(ctx context.Context, filter TaskFilter) error {
	if _, err := NormalizeTags(filter.Tags); err != nil {
		return err
	}
	if err := ValidateTagIDs(filter.TagIDs); err != nil {
		return err
	}
	if err := s.requireKnownTagIDs(ctx, filter.TagIDs); err != nil {
		return err
	}
	if filter.Status != nil && !isValidStatus(*filter.Status) {
		return fmt.Errorf("invalid status: %w", ErrInvalidTask)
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
