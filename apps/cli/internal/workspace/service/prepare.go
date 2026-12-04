package service

import (
	"context"
	"crypto/rand"
	"fmt"
	"strings"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/workspace"
)

// prepare validates a create command and completes it from its project. The
// resulting plan is the single input to execute.
func (s *Service) prepare(ctx context.Context, command workspace.CreateCommand) (workspace.CreatePlan, error) {
	command = normalizeCreateCommand(command)
	if err := validateTaskRun(command.TaskRun); err != nil {
		return workspace.CreatePlan{}, err
	}
	if command.ProjectID == "" || command.Branch == "" || command.SourceBranch == "" {
		return workspace.CreatePlan{}, apperror.New(apperror.InvalidParams,
			"projectId, branch and sourceBranch are required")
	}
	owner, err := s.projectForCreate(ctx, command)
	if err != nil {
		return workspace.CreatePlan{}, err
	}
	sourcePath, err := s.createSourcePath(ctx, owner)
	if err != nil {
		return workspace.CreatePlan{}, err
	}
	return s.newCreatePlan(command, owner, sourcePath), nil
}

func normalizeCreateCommand(command workspace.CreateCommand) workspace.CreateCommand {
	command.WorkspaceName = strings.TrimSpace(command.WorkspaceName)
	command.Branch = strings.TrimSpace(command.Branch)
	command.SourceBranch = strings.TrimSpace(command.SourceBranch)
	if command.ID == "" {
		command.ID = generateWorkspaceID()
	}
	if command.WorkspaceName == "" {
		command.WorkspaceName = command.Branch
	}
	if command.TaskRun != nil {
		command.TaskRun.Prompt = strings.TrimSpace(command.TaskRun.Prompt)
		command.TaskRun.Model = strings.TrimSpace(command.TaskRun.Model)
		if command.TaskRun.AgentKind == "" {
			command.TaskRun.AgentKind = agentkind.Yishan
		}
	}
	return command
}

func validateTaskRun(taskRun *workspace.TaskRunConfig) error {
	// pi is what clients sent before the Yishan agent ran task runs; it runs them now.
	if taskRun == nil || taskRun.AgentKind == agentkind.Yishan || taskRun.AgentKind == agentkind.Pi {
		return nil
	}
	return fmt.Errorf("unsupported task-run agent kind %q; only %q is supported", taskRun.AgentKind, agentkind.Yishan)
}

// projectForCreate reads the command's project; organizationId, when given,
// must be the project's.
func (s *Service) projectForCreate(
	ctx context.Context, command workspace.CreateCommand,
) (project.Project, error) {
	if s.deps.Project == nil {
		return project.Project{}, errLocalDatabase()
	}
	owner, found, err := s.deps.Project(ctx, command.ProjectID)
	if err != nil {
		return project.Project{}, fmt.Errorf("read the project of a new workspace: %w", err)
	}
	if !found || (command.OrganizationID != "" && command.OrganizationID != owner.OrganizationID) {
		return project.Project{}, apperror.New(apperror.NotFound, "project not found: "+command.ProjectID)
	}
	return owner, nil
}

// createSourcePath returns the project's checkout on this machine, or a shared
// clone of its repository.
func (s *Service) createSourcePath(ctx context.Context, owner project.Project) (string, error) {
	if s.deps.WorkspaceStore == nil {
		return "", errLocalDatabase()
	}
	primary, found, err := s.deps.WorkspaceStore.Primary(ctx, owner.ID, s.deps.NodeID)
	if err != nil {
		return "", err
	}
	if found && primary.LocalPath != "" {
		return primary.LocalPath, nil
	}
	if stringValue(owner.RepoURL) == "" {
		return "", apperror.New(apperror.InvalidParams, "the project has no local path and no repository URL")
	}
	return ensureSharedRepoClone(ctx, stringValue(owner.RepoKey), stringValue(owner.RepoURL))
}

func (s *Service) newCreatePlan(
	command workspace.CreateCommand, owner project.Project, sourcePath string,
) workspace.CreatePlan {
	repoKey := stringValue(owner.RepoKey)
	if repoKey == "" {
		repoKey = owner.ID
	}
	return workspace.CreatePlan{
		WorkspaceID:    command.ID,
		LocalTaskID:    command.LocalTaskID,
		OrganizationID: owner.OrganizationID,
		ProjectID:      owner.ID,
		StartedEvent: workspace.StartedEvent{
			WorkspaceID: command.ID, OrganizationID: owner.OrganizationID, ProjectID: owner.ID,
			WorkspaceName: command.WorkspaceName, SourceBranch: command.SourceBranch,
			Branch: command.Branch, NodeID: s.deps.NodeID,
		},
		LocalCreate: &workspace.CreateRequest{
			ID: command.ID, OrganizationID: owner.OrganizationID, NodeID: s.deps.NodeID, ProjectID: owner.ID,
			RepoKey: repoKey, WorkspaceName: command.WorkspaceName, SourcePath: sourcePath,
			TargetBranch: command.Branch, SourceBranch: command.SourceBranch,
			ContextEnabled: owner.ContextEnabled, SetupHook: strings.TrimSpace(owner.SetupScript),
			TaskRun: command.TaskRun,
		},
		Registration: &workspace.Registration{
			ID: command.ID, Name: command.WorkspaceName, NodeID: s.deps.NodeID,
			OrganizationID: owner.OrganizationID, ProjectID: owner.ID, Kind: workspace.KindWorktree,
			Branch: command.Branch, SourceBranch: command.SourceBranch,
		},
	}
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

func stringValue(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
