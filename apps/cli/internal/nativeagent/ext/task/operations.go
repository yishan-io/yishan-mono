package task

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/localtask"
)

// errOutOfScope is returned for a task of another project.
var errOutOfScope = errors.New("task does not belong to the configured project scope")

// operations keeps every call inside the session's project: with a project,
// its tasks; without one, the global tasks only.
type operations struct {
	backend        Backend
	projectID      string
	organizationID string
}

func (o operations) inScope(task localtask.Task) bool {
	if task.ProjectID == nil {
		return o.projectID == ""
	}
	return *task.ProjectID == o.projectID
}

func (o operations) checkScope(task localtask.Task) (localtask.Task, error) {
	if !o.inScope(task) {
		return localtask.Task{}, errOutOfScope
	}
	return task, nil
}

func (o operations) filters(in listInput) localtask.ListParams {
	params := localtask.ListParams{Status: in.statuses(), Tags: in.Tags}
	if in.Priority != "" {
		priority := localtask.Priority(in.Priority)
		params.Priority = &priority
	}
	if in.WorkspaceID != "" {
		params.WorkspaceID = &in.WorkspaceID
	}
	if o.projectID != "" {
		params.ProjectID = &o.projectID
	}
	return params
}

func (o operations) start(ctx context.Context, in startInput) (localtask.Task, error) {
	description, err := in.description()
	if err != nil {
		return localtask.Task{}, err
	}
	params := localtask.CreateParams{
		Title: strings.TrimSpace(in.Title), Description: description,
		Priority: localtask.Priority(in.Priority), Tags: in.Tags,
	}
	if o.projectID != "" {
		params.ProjectID = &o.projectID
		if o.organizationID != "" {
			params.OrganizationID = &o.organizationID
		}
	}
	created, err := o.backend.Create(ctx, params)
	if err != nil {
		return localtask.Task{}, err
	}
	if _, err := o.checkScope(created); err != nil {
		return localtask.Task{}, err
	}
	if in.WorkspaceID != "" {
		link := localtask.LinkWorkspaceParams{TaskID: created.ID, WorkspaceID: in.WorkspaceID}
		if _, err := o.backend.LinkWorkspace(ctx, link); err != nil {
			return localtask.Task{}, fmt.Errorf("task %s was created but could not be linked to "+
				"requested workspace %s: %w", created.ID, in.WorkspaceID, err)
		}
	}
	return created, nil
}

// get finds a task by its id or, failing that, by its key ("YS-12").
func (o operations) get(ctx context.Context, identifier string) (localtask.Task, error) {
	found, err := o.backend.Get(ctx, localtask.IDParams{ID: identifier})
	if err == nil {
		return o.checkScope(found)
	}
	if !errors.Is(err, localtask.ErrTaskNotFound) {
		return localtask.Task{}, err
	}
	results, searchErr := o.backend.Search(
		ctx,
		localtask.SearchParams{Query: identifier, ListParams: o.filters(listInput{})},
	)
	if searchErr != nil {
		return localtask.Task{}, errors.Join(err, searchErr)
	}
	for _, result := range results {
		if result.TaskKey != nil && *result.TaskKey == identifier && o.inScope(result.Task) {
			return result.Task, nil
		}
	}
	return localtask.Task{}, err
}

func (o operations) list(ctx context.Context, in listInput) ([]localtask.Task, error) {
	tasks, err := o.backend.List(ctx, o.filters(in))
	if err != nil {
		return nil, err
	}
	scoped := make([]localtask.Task, 0, len(tasks))
	for _, task := range tasks {
		if o.inScope(task) {
			scoped = append(scoped, task)
		}
	}
	return scoped, nil
}

func (o operations) search(ctx context.Context, in searchInput) ([]localtask.Task, error) {
	query := strings.TrimSpace(in.Query)
	if query == "" {
		return nil, errors.New("search query must not be empty")
	}
	results, err := o.backend.Search(ctx, localtask.SearchParams{Query: query, ListParams: o.filters(in.listInput)})
	if err != nil {
		return nil, err
	}
	scoped := make([]localtask.Task, 0, len(results))
	for _, result := range results {
		if o.inScope(result.Task) {
			scoped = append(scoped, result.Task)
		}
	}
	return scoped, nil
}

func (o operations) update(ctx context.Context, in updateInput) (localtask.Task, error) {
	found, err := o.get(ctx, in.ID)
	if err != nil {
		return localtask.Task{}, err
	}
	updated, err := o.backend.Update(ctx, in.params(found.ID))
	if err != nil {
		return localtask.Task{}, err
	}
	return o.checkScope(updated)
}
