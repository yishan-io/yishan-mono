package localtask

import (
	"context"
	"errors"
	"fmt"
)

// ListContextRoots derives Memory indexing roots from authoritative Local Task records.
func (s *Service) ListContextRoots(ctx context.Context) ([]ContextRoot, error) {
	tasks, err := s.deps.Repository.List(ctx, TaskFilter{})
	if err != nil {
		return nil, fmt.Errorf("list local tasks for context indexing: %w", err)
	}
	roots := make([]ContextRoot, 0, len(tasks))
	for _, task := range tasks {
		root, resolveErr := s.contextRoot(task)
		if errors.Is(resolveErr, ErrContextUnavailable) {
			continue
		}
		if resolveErr != nil {
			return nil, fmt.Errorf("resolve task context %s: %w", task.ID, resolveErr)
		}
		roots = append(roots, root)
	}
	return roots, nil
}

func (s *Service) contextRoot(task Task) (ContextRoot, error) {
	directory, err := s.resolveContextDirectory(task)
	if err != nil {
		return ContextRoot{}, err
	}
	projectID := ""
	if task.ProjectID != nil {
		projectID = *task.ProjectID
	}
	return ContextRoot{
		TaskID: task.ID, TaskTitle: task.Title, ProjectID: projectID, Directory: directory,
	}, nil
}
