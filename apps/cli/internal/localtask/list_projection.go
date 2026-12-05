package localtask

import (
	"context"
	"sort"
	"strings"
)

// ListProjection returns Task Hub rows with project display metadata resolved in bulk.
func (s *Service) ListProjection(
	ctx context.Context,
	req ListProjectionParams,
) (ListProjection, error) {
	filter := taskFilter(req.ListParams)
	if err := s.validateFilter(ctx, &filter); err != nil {
		return ListProjection{}, err
	}
	tasks, err := s.listProjectionTasks(ctx, req, filter)
	if err != nil {
		return ListProjection{}, err
	}
	total := len(tasks)
	projectsByID, err := s.resolveListProjects(ctx, tasks)
	if err != nil {
		return ListProjection{}, err
	}
	tasks = projectPage(tasks, req.Offset, req.Limit)
	return ListProjection{Tasks: tasks, ProjectsByID: projectsByID, Total: total}, nil
}

func (s *Service) resolveListProjects(
	ctx context.Context,
	tasks []Task,
) (map[string]ProjectDisplay, error) {
	if s.deps.ProjectResolver == nil {
		return map[string]ProjectDisplay{}, nil
	}
	projectIDs := taskProjectIDs(tasks)
	if len(projectIDs) == 0 {
		return map[string]ProjectDisplay{}, nil
	}
	return s.deps.ProjectResolver.ResolveTaskProjects(ctx, projectIDs)
}

// taskProjectIDs returns the sorted, distinct projects of tasks. Folder tasks
// carry their own display name and are left out.
func taskProjectIDs(tasks []Task) []string {
	seen := make(map[string]struct{})
	projectIDs := make([]string, 0)
	for _, task := range tasks {
		if task.ProjectID == nil || task.ProjectKind != nil {
			continue
		}
		if _, exists := seen[*task.ProjectID]; exists {
			continue
		}
		seen[*task.ProjectID] = struct{}{}
		projectIDs = append(projectIDs, *task.ProjectID)
	}
	sort.Strings(projectIDs)
	return projectIDs
}

func (s *Service) listProjectionTasks(
	ctx context.Context,
	req ListProjectionParams,
	filter TaskFilter,
) ([]Task, error) {
	query := strings.TrimSpace(req.Query)
	if query == "" {
		return s.deps.TaskStore.List(ctx, filter)
	}
	results, err := s.deps.TaskStore.Search(ctx, query, filter)
	if err != nil {
		return nil, err
	}
	tasks := make([]Task, len(results))
	for index, result := range results {
		tasks[index] = result.Task
	}
	return tasks, nil
}

func projectPage(tasks []Task, offset, limit int) []Task {
	if offset < 0 || limit < 0 || offset >= len(tasks) {
		return []Task{}
	}
	if limit == 0 || offset+limit > len(tasks) {
		return tasks[offset:]
	}
	return tasks[offset : offset+limit]
}
