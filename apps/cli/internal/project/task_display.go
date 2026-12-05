package project

import (
	"context"

	domain "yishan/apps/cli/internal/localtask"
)

// ResolveTaskProject resolves a linked workspace's project to its display
// metadata from the local store.
func (s *Service) ResolveTaskProject(ctx context.Context, projectID string) (domain.ProjectDisplay, bool, error) {
	project, found, err := s.Project(ctx, projectID)
	if err != nil || !found {
		return domain.ProjectDisplay{}, false, err
	}
	return taskProjectDisplay(project), true, nil
}

// ResolveTaskProjects resolves Task Hub project display metadata for many
// projects at once.
func (s *Service) ResolveTaskProjects(
	ctx context.Context,
	projectIDs []string,
) (map[string]domain.ProjectDisplay, error) {
	resolved := make(map[string]domain.ProjectDisplay)
	for _, projectID := range projectIDs {
		project, found, err := s.ResolveTaskProject(ctx, projectID)
		if err != nil {
			return nil, err
		}
		if found {
			resolved[projectID] = project
		}
	}
	return resolved, nil
}

func taskProjectDisplay(project Project) domain.ProjectDisplay {
	return domain.ProjectDisplay{ID: project.ID, Name: project.Name, Icon: project.Icon, Color: project.Color}
}
