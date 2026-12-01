// Package localtask is the Node application service for localTask.* RPCs.
package localtask

import (
	"context"
	"errors"
	"os"
	"path/filepath"

	"github.com/google/uuid"

	eventbus "yishan/apps/cli/internal/events"
	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// WorkspaceRegistry exposes open local workspaces on this node.
type WorkspaceRegistry interface {
	Get(workspaceID string) (workspace.Workspace, bool)
	List() []workspace.Workspace
}

// Deps are the explicit dependencies of the Local Task application service.
type Deps struct {
	Repository          domain.Repository
	Registry            WorkspaceRegistry
	WorkspaceStore      workspace.WorkspaceStore
	ProjectResolver     domain.ProjectResolver
	KeyAllocator        KeyAllocator
	Events              *eventbus.Hub
	TaskContextsChanged func()
	TaskTitleChanged    func(context.Context, string, string)
	TemplateStore       *TemplateStore
}

// Service validates and orchestrates Local Task lifecycle operations.
type Service struct {
	deps Deps
}

// NewService builds the Local Task application service.
func NewService(deps Deps) *Service {
	return &Service{deps: deps}
}

// Register binds the Local Task methods to their typed implementations.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodLocalTaskCreate, s.Create)
	rpc.Register(router, rpc.MethodLocalTaskGet, s.Get)
	rpc.Register(router, rpc.MethodLocalTaskGetDetails, s.GetDetails)
	rpc.Register(router, rpc.MethodLocalTaskGetContextDetails, s.GetContextDetails)
	rpc.Register(router, rpc.MethodLocalTaskGetTemplates, s.GetTaskTemplates)
	rpc.Register(router, rpc.MethodLocalTaskSetTemplates, s.SetTaskTemplates)
	rpc.Register(router, rpc.MethodLocalTaskList, s.List)
	rpc.Register(router, rpc.MethodLocalTaskListProjection, s.ListProjection)
	rpc.Register(router, rpc.MethodLocalTaskListTags, func(ctx context.Context, _ struct{}) ([]string, error) {
		return s.ListTags(ctx)
	})
	rpc.Register(
		router,
		rpc.MethodLocalTaskListTagCatalog,
		func(ctx context.Context, _ struct{}) ([]domain.Tag, error) {
			return s.deps.Repository.ListTags(ctx)
		},
	)
	rpc.Register(router, rpc.MethodLocalTaskUpdateTagColor, s.UpdateTagColor)
	rpc.Register(router, rpc.MethodLocalTaskCreateTag, s.CreateTag)
	rpc.Register(router, rpc.MethodLocalTaskRenameTag, s.RenameTag)
	rpc.Register(router, rpc.MethodLocalTaskDeleteTag, s.DeleteTag)
	rpc.Register(router, rpc.MethodLocalTaskUpdate, s.Update)
	rpc.Register(router, rpc.MethodLocalTaskSearch, s.Search)
	rpc.Register(router, rpc.MethodLocalTaskLinkWorkspace, s.LinkWorkspace)
	rpc.Register(router, rpc.MethodLocalTaskUnlinkWorkspace, s.UnlinkWorkspace)
	rpc.Register(router, rpc.MethodLocalTaskUpdateWorkspaceLinkStatus, s.UpdateWorkspaceLinkStatus)
	rpc.Register(router, rpc.MethodLocalTaskListWorkspaceLinks, s.ListWorkspaceLinks)
	rpc.Register(router, rpc.MethodLocalTaskListTaskLinks, s.ListTaskLinks)
	rpc.Register(router, rpc.MethodLocalTaskReadDocument, s.ReadDocument)
	rpc.Register(router, rpc.MethodLocalTaskWriteDocument, s.WriteDocument)
	rpc.Register(router, rpc.MethodLocalTaskAppendNote, s.AppendNote)
	rpc.Register(router, rpc.MethodLocalTaskFinish, s.Finish)
}

// publishTaskChanged emits a localTaskChanged event to the frontend event hub.
func (s *Service) publishTaskChanged() {
	if s.deps.Events == nil {
		return
	}
	s.deps.Events.Publish(eventbus.Event{
		Topic:   eventbus.TopicLocalTaskChanged,
		Payload: map[string]any{},
	})
}

// GetTaskTemplates returns the current template collection and agent default.
func (s *Service) GetTaskTemplates(ctx context.Context, _ struct{}) (domain.LocalTaskTemplatesResult, error) {
	if s.deps.TemplateStore == nil {
		return domain.LocalTaskTemplatesResult{Templates: defaultTemplateList(), AgentDefaultID: builtInTemplateID}, nil
	}
	templates, err := s.deps.TemplateStore.Load()
	if err != nil {
		return domain.LocalTaskTemplatesResult{}, err
	}
	return domain.LocalTaskTemplatesResult{
		Templates: templates.Templates, AgentDefaultID: templates.AgentDefaultID,
	}, nil
}

// SetTaskTemplates replaces the full custom template collection.
func (s *Service) SetTaskTemplates(
	ctx context.Context, req domain.LocalTaskSetTemplatesParams,
) (domain.LocalTaskTemplatesResult, error) {
	if s.deps.TemplateStore == nil {
		return domain.LocalTaskTemplatesResult{}, ErrInvalidTemplates
	}
	if err := s.deps.TemplateStore.Save(domain.TemplatesData{
		Templates: req.Templates, AgentDefaultID: req.AgentDefaultID,
	}); err != nil {
		return domain.LocalTaskTemplatesResult{}, err
	}
	return s.GetTaskTemplates(ctx, struct{}{})
}

// Create validates, reserves a key, and persists a new Local Task.
func (s *Service) Create(ctx context.Context, req domain.LocalTaskCreateParams) (domain.Task, error) {
	task, err := buildNewTask(req)
	if err != nil {
		return domain.Task{}, err
	}
	existing, err := s.deps.Repository.Get(ctx, task.ID)
	if err == nil {
		return existing, nil
	}
	if !errors.Is(err, domain.ErrTaskNotFound) {
		return domain.Task{}, err
	}
	task.TaskKey, err = s.allocateTaskKey(ctx, task)
	if err != nil {
		return domain.Task{}, err
	}
	created, err := s.deps.Repository.Create(ctx, task)
	if errors.Is(err, domain.ErrTaskAlreadyExists) {
		return s.deps.Repository.Get(ctx, task.ID)
	}
	if err != nil {
		return domain.Task{}, err
	}
	s.notifyTaskCreated()
	return created, nil
}

func buildNewTask(req domain.LocalTaskCreateParams) (domain.Task, error) {
	taskID := uuid.NewString()
	if _, err := uuid.Parse(req.ID); err == nil {
		taskID = req.ID
	}
	task := domain.Task{
		ID:             taskID,
		ProjectID:      req.ProjectID,
		ProjectKind:    req.ProjectKind,
		ProjectName:    req.ProjectName,
		OrganizationID: req.OrganizationID,
		Title:          req.Title,
		Description:    req.Description,
		Status:         domain.StatusNew,
		Priority:       req.Priority,
		Tags:           req.Tags,
		TagRefs:        req.TagRefs,
	}
	if task.Priority == "" {
		task.Priority = domain.PriorityMedium
	}
	return task, domain.ValidateTask(task)
}

func (s *Service) notifyTaskCreated() {
	if s.deps.TaskContextsChanged != nil {
		s.deps.TaskContextsChanged()
	}
	s.publishTaskChanged()
}

// Get loads one Local Task.
func (s *Service) Get(ctx context.Context, req domain.LocalTaskIDParams) (domain.Task, error) {
	taskID, err := requireIdentifier(req.ID, "id")
	if err != nil {
		return domain.Task{}, err
	}
	task, err := s.deps.Repository.Get(ctx, taskID)
	return task, err
}

// List loads Local Tasks matching optional filters.
func (s *Service) List(ctx context.Context, req domain.LocalTaskListParams) ([]domain.Task, error) {
	filter := taskFilter(req)
	if err := s.validateFilter(ctx, filter); err != nil {
		return nil, err
	}
	tasks, err := s.deps.Repository.List(ctx, filter)
	return tasks, err
}

// Update validates and applies Local Task metadata and lifecycle changes.
func (s *Service) Update(ctx context.Context, req domain.LocalTaskUpdateParams) (domain.Task, error) {
	taskID, err := requireIdentifier(req.ID, "id")
	if err != nil {
		return domain.Task{}, err
	}
	update := domain.TaskUpdate{
		Title:       req.Title,
		Description: req.Description,
		Status:      req.Status,
		Priority:    req.Priority,
		Tags:        req.Tags,
		TagRefs:     req.TagRefs,
	}
	if err := domain.ValidateTaskUpdate(update); err != nil {
		return domain.Task{}, err
	}
	updated, err := s.deps.Repository.Update(ctx, taskID, update)
	if err != nil {
		return domain.Task{}, err
	}
	if req.Title != nil && s.deps.TaskTitleChanged != nil {
		s.deps.TaskTitleChanged(ctx, updated.ID, updated.Title)
	}
	s.publishTaskChanged()
	return updated, nil
}

// Search searches Local Task metadata with optional filters.
func (s *Service) Search(ctx context.Context, req domain.LocalTaskSearchParams) ([]domain.SearchResult, error) {
	query, err := requireIdentifier(req.Query, "query")
	if err != nil {
		return nil, err
	}
	filter := taskFilter(req.LocalTaskListParams)
	if err := s.validateFilter(ctx, filter); err != nil {
		return nil, err
	}
	results, err := s.deps.Repository.Search(ctx, query, filter)
	return results, err
}

// ListTags returns global Local Task tag suggestions.
func (s *Service) ListTags(ctx context.Context) ([]string, error) {
	tags, err := s.deps.Repository.ListTags(ctx)
	if err != nil {
		return nil, err
	}
	return tagNames(tags), nil
}

// UpdateTagColor validates and changes a global Local Task tag catalog color.
func (s *Service) UpdateTagColor(ctx context.Context, req domain.LocalTaskUpdateTagColorParams) (domain.Tag, error) {
	if err := req.ValidateWire(); err != nil {
		return domain.Tag{}, err
	}
	update := domain.TagColorUpdate{Color: req.Color}
	selectorCount := 0
	for _, selector := range []string{req.ID, req.Tag, req.Key} {
		if selector != "" {
			selectorCount++
		}
	}
	if selectorCount != 1 {
		return domain.Tag{}, domain.ErrInvalidTag
	}
	id := req.ID
	if id != "" {
		if err := domain.ValidateTagID(id); err != nil {
			return domain.Tag{}, err
		}
	}
	if req.Tag != "" {
		displayName, err := domain.NormalizeTag(req.Tag)
		if err != nil {
			return domain.Tag{}, err
		}
		update.DisplayName = &displayName
	} else if req.Key != "" {
		if err := domain.ValidateTagKey(req.Key); err != nil {
			return domain.Tag{}, err
		}
	} else if id == "" {
		return domain.Tag{}, domain.ErrInvalidTag
	}
	if err := domain.ValidateTagColor(update.Color); err != nil {
		return domain.Tag{}, err
	}
	if id == "" {
		id = req.Key
	}
	return s.deps.Repository.UpdateTagColor(ctx, id, update)
}

// CreateTag validates and creates one stable Local Task tag.
func (s *Service) CreateTag(ctx context.Context, req domain.LocalTaskCreateTagParams) (domain.Tag, error) {
	name, err := domain.NormalizeTag(req.Name)
	if err != nil {
		return domain.Tag{}, err
	}
	return s.deps.Repository.CreateTag(ctx, domain.TagCreate{Name: name})
}

// RenameTag validates and renames one stable Local Task tag, reporting a merge when one occurs.
func (s *Service) RenameTag(
	ctx context.Context,
	req domain.LocalTaskRenameTagParams,
) (domain.LocalTaskRenameTagResult, error) {
	id := req.ID
	if err := domain.ValidateTagID(id); err != nil {
		return domain.LocalTaskRenameTagResult{}, err
	}
	name, err := domain.NormalizeTag(req.Name)
	if err != nil {
		return domain.LocalTaskRenameTagResult{}, err
	}
	tag, err := s.deps.Repository.RenameTag(ctx, id, name)
	if err != nil {
		return domain.LocalTaskRenameTagResult{}, err
	}
	response := domain.LocalTaskRenameTagResult{Tag: tag}
	if tag.ID != id {
		response.RemovedTagID = &id
	}
	return response, nil
}

// DeleteTag validates and deletes one stable Local Task tag.
func (s *Service) DeleteTag(
	ctx context.Context,
	req domain.LocalTaskDeleteTagParams,
) (domain.LocalTaskDeleteTagResult, error) {
	id := req.ID
	if err := domain.ValidateTagID(id); err != nil {
		return domain.LocalTaskDeleteTagResult{}, err
	}
	if err := s.deps.Repository.DeleteTag(ctx, id); err != nil {
		return domain.LocalTaskDeleteTagResult{}, err
	}
	return domain.LocalTaskDeleteTagResult{DeletedTagID: id}, nil
}

func tagNames(tags []domain.Tag) []string {
	names := make([]string, len(tags))
	for index, tag := range tags {
		names[index] = tag.Name
	}
	return names
}

// GetContextDetails derives approved v1 document paths for one Local Task.
func (s *Service) GetContextDetails(ctx context.Context, req domain.LocalTaskIDParams) (domain.ContextDetails, error) {
	taskID, err := requireIdentifier(req.ID, "id")
	if err != nil {
		return domain.ContextDetails{}, err
	}
	task, err := s.deps.Repository.Get(ctx, taskID)
	if err != nil {
		return domain.ContextDetails{}, err
	}
	directory, err := s.resolveContextDirectory(task)
	if err != nil {
		return domain.ContextDetails{}, err
	}
	return buildContextDetails(directory), nil
}

func (s *Service) resolveContextDirectory(task domain.Task) (string, error) {
	workspaces := make([]domain.ContextWorkspace, 0)
	if s.deps.Registry != nil {
		for _, localWorkspace := range s.deps.Registry.List() {
			workspaces = append(workspaces, domain.ContextWorkspace{
				ID: localWorkspace.ID, ProjectID: localWorkspace.ProjectID, WorktreePath: localWorkspace.Path,
			})
		}
	}
	return domain.ResolveTaskContextPath(task, workspaces)
}

var contextDocumentNames = []string{"plan.md", "notes.md", "outcome.md"}

func buildContextDetails(directory string) domain.ContextDetails {
	details := domain.ContextDetails{Directory: directory, Files: make([]domain.ContextFile, 0)}
	for _, name := range contextDocumentNames {
		path := filepath.Join(directory, name)
		if isRegularFile(path) {
			details.Files = append(details.Files, domain.ContextFile{Name: name, Path: path})
		}
	}
	return details
}

func isRegularFile(path string) bool {
	fileInfo, err := os.Stat(path)
	return err == nil && fileInfo.Mode().IsRegular()
}
