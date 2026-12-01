package service

import (
	"context"
	"crypto/rand"
	"fmt"
	"strings"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/workspace"
)

// prepare validates and normalizes a create command into either a direct
// create (explicit source path) or a project worktree create. Workspaces are
// always created on this daemon's node. The resulting plan is the single
// input to execute.
func (s *Service) prepare(ctx context.Context, command workspace.CreateCommand) (workspace.CreatePlan, error) {
	normalized := normalizeCreateCommand(command)
	if normalized.ID == "" {
		normalized.ID = generateWorkspaceID()
	}
	if normalized.WorkspaceName == "" {
		normalized.WorkspaceName = fallbackWorkspaceName(normalized)
	}
	if err := validateTaskRun(normalized.TaskRun); err != nil {
		return workspace.CreatePlan{}, err
	}
	if normalized.Kind == string(workspace.KindPrimary) {
		return workspace.CreatePlan{}, fmt.Errorf(
			"workspace create only supports worktree workspaces; create a new project to create a primary workspace",
		)
	}
	if normalized.NodeID != "" && normalized.NodeID != s.deps.NodeID {
		return workspace.CreatePlan{}, apperror.New(apperror.InvalidParams,
			"workspaces are created on this machine; nodeId must be this daemon's node")
	}
	normalized.NodeID = s.deps.NodeID
	if isDirectCreate(normalized) {
		return prepareDirectCreate(normalized), nil
	}
	prepared, err := s.prepareWorktreeCreate(ctx, normalized)
	if err != nil {
		return workspace.CreatePlan{}, err
	}
	return prepared, nil
}

func normalizeCreateCommand(command workspace.CreateCommand) workspace.CreateCommand {
	command.ID = strings.TrimSpace(command.ID)
	command.LocalTaskID = strings.TrimSpace(command.LocalTaskID)
	command.OrganizationID = strings.TrimSpace(command.OrganizationID)
	command.NodeID = strings.TrimSpace(command.NodeID)
	command.ProjectID = strings.TrimSpace(command.ProjectID)
	command.RepoKey = strings.TrimSpace(command.RepoKey)
	command.WorkspaceName = strings.TrimSpace(command.WorkspaceName)
	command.SourcePath = strings.TrimSpace(command.SourcePath)
	command.TargetBranch = strings.TrimSpace(command.TargetBranch)
	command.SourceBranch = strings.TrimSpace(command.SourceBranch)
	command.SetupHook = strings.TrimSpace(command.SetupHook)
	command.Kind = strings.TrimSpace(command.Kind)
	command.Branch = strings.TrimSpace(command.Branch)
	if command.TaskRun != nil {
		command.TaskRun.AgentKind = strings.TrimSpace(command.TaskRun.AgentKind)
		command.TaskRun.Prompt = strings.TrimSpace(command.TaskRun.Prompt)
		command.TaskRun.Model = strings.TrimSpace(command.TaskRun.Model)
		if command.TaskRun.AgentKind == "" {
			command.TaskRun.AgentKind = agentkind.Pi
		}
	}
	if command.Kind == "" {
		command.Kind = string(workspace.KindWorktree)
	}
	return command
}

func validateTaskRun(taskRun *workspace.TaskRunConfig) error {
	if taskRun == nil || taskRun.AgentKind == agentkind.Pi {
		return nil
	}
	return fmt.Errorf("unsupported task-run agent kind %q; only %q is supported", taskRun.AgentKind, agentkind.Pi)
}

func fallbackWorkspaceName(command workspace.CreateCommand) string {
	for _, value := range []string{command.Branch, command.TargetBranch, command.ID} {
		if value = strings.TrimSpace(value); value != "" {
			return value
		}
	}
	return ""
}

func isDirectCreate(command workspace.CreateCommand) bool {
	return command.SourcePath != "" || command.RepoKey != "" || command.TargetBranch != ""
}

func prepareDirectCreate(command workspace.CreateCommand) workspace.CreatePlan {
	createReq := workspace.CreateRequest{
		ID:             command.ID,
		OrganizationID: command.OrganizationID,
		NodeID:         command.NodeID,
		ProjectID:      command.ProjectID,
		RepoKey:        command.RepoKey,
		WorkspaceName:  command.WorkspaceName,
		SourcePath:     command.SourcePath,
		TargetBranch:   command.TargetBranch,
		SourceBranch:   command.SourceBranch,
		ContextEnabled: command.ContextEnabled,
		SetupHook:      command.SetupHook,
		TaskRun:        command.TaskRun,
	}
	var registration *workspace.Registration
	if command.OrganizationID != "" && command.ProjectID != "" && command.NodeID != "" {
		registration = &workspace.Registration{
			ID:             command.ID,
			NodeID:         command.NodeID,
			OrganizationID: command.OrganizationID,
			ProjectID:      command.ProjectID,
			Kind:           workspace.Kind(command.Kind),
			Branch:         command.TargetBranch,
			SourceBranch:   command.SourceBranch,
		}
	}
	return workspace.CreatePlan{
		WorkspaceID:    command.ID,
		LocalTaskID:    command.LocalTaskID,
		OrganizationID: command.OrganizationID,
		ProjectID:      command.ProjectID,
		StartedEvent:   buildStartedEvent(command, command.NodeID, command.TargetBranch),
		LocalCreate:    &createReq,
		Registration:   registration,
	}
}

func (s *Service) prepareWorktreeCreate(
	ctx context.Context,
	command workspace.CreateCommand,
) (workspace.CreatePlan, error) {
	if command.OrganizationID == "" || command.ProjectID == "" {
		return workspace.CreatePlan{}, fmt.Errorf("organizationId and projectId are required")
	}
	if command.Branch == "" || command.SourceBranch == "" {
		return workspace.CreatePlan{}, fmt.Errorf("branch and sourceBranch are required")
	}
	nodeID := s.deps.NodeID
	project, err := s.loadProjectForCreate(command.OrganizationID, command.ProjectID)
	if err != nil {
		return workspace.CreatePlan{}, err
	}
	sourcePath, err := s.resolveLocalCreateSourcePath(
		ctx,
		command.ProjectID,
		nodeID,
		project,
	)
	if err != nil {
		return workspace.CreatePlan{}, err
	}
	createReq := workspace.CreateRequest{
		ID:             command.ID,
		OrganizationID: command.OrganizationID,
		NodeID:         nodeID,
		ProjectID:      command.ProjectID,
		RepoKey:        project.RepoKey,
		WorkspaceName:  command.WorkspaceName,
		SourcePath:     sourcePath,
		TargetBranch:   command.Branch,
		SourceBranch:   command.SourceBranch,
		ContextEnabled: project.ContextEnabled,
		SetupHook:      project.SetupScript,
		TaskRun:        command.TaskRun,
	}
	registration := workspace.Registration{
		ID:             command.ID,
		NodeID:         nodeID,
		OrganizationID: command.OrganizationID,
		ProjectID:      command.ProjectID,
		Kind:           workspace.KindWorktree,
		Branch:         command.Branch,
		SourceBranch:   command.SourceBranch,
	}
	return workspace.CreatePlan{
		WorkspaceID:    command.ID,
		LocalTaskID:    command.LocalTaskID,
		OrganizationID: command.OrganizationID,
		ProjectID:      command.ProjectID,
		StartedEvent:   buildStartedEvent(command, nodeID, command.Branch),
		LocalCreate:    &createReq,
		Registration:   &registration,
	}, nil
}

func buildStartedEvent(command workspace.CreateCommand, nodeID string, branch string) workspace.StartedEvent {
	return workspace.StartedEvent{
		WorkspaceID:    command.ID,
		OrganizationID: command.OrganizationID,
		ProjectID:      command.ProjectID,
		WorkspaceName:  command.WorkspaceName,
		SourceBranch:   command.SourceBranch,
		Branch:         strings.TrimSpace(branch),
		NodeID:         strings.TrimSpace(nodeID),
	}
}

func (s *Service) loadProjectForCreate(organizationID string, projectID string) (createProject, error) {
	projects, err := s.listCreateProjects(context.Background(), organizationID)
	if err != nil {
		return createProject{}, fmt.Errorf("load project metadata: %w", err)
	}
	for _, project := range projects {
		if project.ID == projectID {
			return project, nil
		}
	}
	return createProject{}, fmt.Errorf("project %s not found in organization %s", projectID, organizationID)
}

func (s *Service) resolveLocalCreateSourcePath(
	ctx context.Context,
	projectID string,
	nodeID string,
	project createProject,
) (string, error) {
	primary, err := s.resolvePrimaryWorkspaceForNode(projectID, nodeID)
	if err == nil {
		return strings.TrimSpace(primary.LocalPath), nil
	}
	if strings.TrimSpace(project.RepoURL) == "" {
		return "", fmt.Errorf(
			"no primary workspace found on node %s for project %s and project has no repo URL; create a primary "+
				"workspace first",
			nodeID,
			projectID,
		)
	}
	return ensureSharedRepoClone(ctx, project.RepoKey, project.RepoURL)
}

func (s *Service) resolvePrimaryWorkspaceForNode(
	projectID string,
	nodeID string,
) (workspace.Record, error) {
	records, err := s.localWorkspaceRecords(context.Background(), projectID)
	if err != nil {
		return workspace.Record{}, fmt.Errorf("load project workspaces: %w", err)
	}
	for _, record := range records {
		if record.Kind == workspace.KindPrimary && record.NodeID == nodeID &&
			strings.TrimSpace(record.LocalPath) != "" {
			return record, nil
		}
	}
	return workspace.Record{}, fmt.Errorf(
		"no primary workspace found on node %s for project %s; create one first",
		nodeID,
		projectID,
	)
}

func generateWorkspaceID() string {
	id := make([]byte, 16)
	if _, err := rand.Read(id); err != nil {
		return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
			uint32(time.Now().UnixNano()),
			uint16(time.Now().UnixNano()>>16),
			0x4000,
			0x8000,
			uint64(time.Now().UnixNano()))
	}
	id[6] = (id[6] & 0x0f) | 0x40
	id[8] = (id[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		id[0:4], id[4:6], id[6:8], id[8:10], id[10:16])
}

// createProject is the domain-shaped project metadata needed for create routing
// (a transport-free view of the api-service project record).
type createProject struct {
	ID             string
	RepoKey        string
	RepoURL        string
	SetupScript    string
	ContextEnabled bool
}

// listCreateProjects reads the organization's projects from the local store, which
// is the source of truth for project metadata.
func (s *Service) listCreateProjects(ctx context.Context, organizationID string) ([]createProject, error) {
	if s.deps.ListProjects == nil {
		return nil, fmt.Errorf("load project metadata: project storage is not available")
	}
	stored, err := s.deps.ListProjects(ctx, organizationID)
	if err != nil {
		return nil, fmt.Errorf("load project metadata: %w", err)
	}
	projects := make([]createProject, 0, len(stored))
	for _, project := range stored {
		projects = append(projects, createProject{
			ID: project.ID, RepoKey: stringValue(project.RepoKey), RepoURL: stringValue(project.RepoURL),
			SetupScript: project.SetupScript, ContextEnabled: project.ContextEnabled,
		})
	}
	return projects, nil
}

func (s *Service) localWorkspaceRecords(ctx context.Context, projectID string) ([]workspace.Record, error) {
	if s.deps.Store == nil {
		return []workspace.Record{}, nil
	}
	rows, err := s.deps.Store.ListLiveByProject(ctx, projectID)
	if err != nil {
		return nil, fmt.Errorf("load local project workspaces: %w", err)
	}
	return rows, nil
}

func stringValue(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
