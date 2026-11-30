package agent

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	setup "yishan/apps/cli/internal/agent/setup"
	"yishan/apps/cli/internal/rpc"
)

// PiToolsListResult preserves the tools-list envelope.
type PiToolsListResult struct {
	Tools []string `json:"tools"`
}

// PiExtensionsListResult preserves the extensions-list envelope.
type PiExtensionsListResult struct {
	Extensions []setup.PiExtensionInfo `json:"extensions"`
}

// PiAgentsListResult preserves the agent-definitions list envelope.
type PiAgentsListResult struct {
	Agents []setup.PiAgentInfo `json:"agents"`
}

// managedCommandTimeout bounds pi/npx installs and removals so a stalled
// network fetch cannot occupy an RPC handler slot indefinitely.
const managedCommandTimeout = 10 * time.Minute

func (s *Service) ToolsList(ctx context.Context) (PiToolsListResult, error) {
	tools, err := setup.ListPiTools(ctx)
	if err != nil {
		return PiToolsListResult{}, fmt.Errorf("list pi tools: %w", err)
	}
	return PiToolsListResult{Tools: tools}, nil
}

func (s *Service) ExtensionsList(ctx context.Context) (PiExtensionsListResult, error) {
	extensions, err := setup.ListPiExtensions()
	if err != nil {
		return PiExtensionsListResult{}, fmt.Errorf("list pi extensions: %w", err)
	}
	setup.CheckPiExtensionUpdates(ctx, extensions)
	return PiExtensionsListResult{Extensions: extensions}, nil
}

func (s *Service) ExtensionsInstall(
	ctx context.Context,
	req rpc.CustomizeExtensionSourceParams,
) (rpc.InstalledResult, error) {
	source, err := requireExtensionSource(req.Source)
	if err != nil {
		return rpc.InstalledResult{}, err
	}
	commandCtx, cancel := context.WithTimeout(ctx, managedCommandTimeout)
	defer cancel()
	if err := setup.InstallPiExtension(commandCtx, source); err != nil {
		return rpc.InstalledResult{}, rpc.NewRPCError(rpc.CodeServerError, "install pi extension: "+err.Error())
	}
	return rpc.InstalledResult{Installed: true}, nil
}

// CustomizeExtensionsRemove implements customize.extensions.remove with the
// official-extension gating: official extensions are part of the managed base
// install that `yishan setup` restores, so they are updated through the panel
// but not removable.
func (s *Service) ExtensionsRemove(
	ctx context.Context,
	req rpc.CustomizeExtensionSourceParams,
) (rpc.RemovedResult, error) {
	source, err := requireExtensionSource(req.Source)
	if err != nil {
		return rpc.RemovedResult{}, err
	}
	if rejectErr := extensionRemoveTargetError(source); rejectErr != nil {
		return rpc.RemovedResult{}, rejectErr
	}
	commandCtx, cancel := context.WithTimeout(ctx, managedCommandTimeout)
	defer cancel()
	if err := setup.RemovePiExtension(commandCtx, source); err != nil {
		return rpc.RemovedResult{}, rpc.NewRPCError(rpc.CodeServerError, "remove pi extension: "+err.Error())
	}
	return rpc.RemovedResult{Removed: true}, nil
}

func (s *Service) ExtensionsUpdate(
	ctx context.Context,
	req rpc.CustomizeExtensionSourceParams,
) (rpc.UpdatedResult, error) {
	source, err := requireExtensionSource(req.Source)
	if err != nil {
		return rpc.UpdatedResult{}, err
	}
	commandCtx, cancel := context.WithTimeout(ctx, managedCommandTimeout)
	defer cancel()
	if err := setup.UpdatePiExtension(commandCtx, source); err != nil {
		return rpc.UpdatedResult{}, rpc.NewRPCError(rpc.CodeServerError, "update pi extension: "+err.Error())
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

func requireExtensionSource(source string) (string, error) {
	value := strings.TrimSpace(source)
	if value == "" {
		return "", rpc.NewRPCError(rpc.CodeInvalidParams, "source is required")
	}
	return value, nil
}

// extensionRemoveTargetError rejects removing official extensions: they are
// part of the managed base install that `yishan setup` restores, so they are
// updated through the panel but not removable.
func extensionRemoveTargetError(source string) error {
	extensions, err := setup.ListPiExtensions()
	if err != nil {
		return nil // the remove attempt itself surfaces the real error
	}
	for _, ext := range extensions {
		if ext.Source == source && ext.Official {
			return rpc.NewRPCError(
				rpc.CodeInvalidParams,
				"official extensions are managed by yishan setup and cannot be removed",
			)
		}
	}
	return nil
}

func (s *Service) AgentsList(ctx context.Context) (PiAgentsListResult, error) {
	agents, err := setup.ListPiAgents()
	if err != nil {
		return PiAgentsListResult{}, fmt.Errorf("list pi agents: %w", err)
	}
	return PiAgentsListResult{Agents: agents}, nil
}

func (s *Service) AgentsDetail(ctx context.Context, req rpc.CustomizeAgentNameParams) (setup.PiAgentDetail, error) {
	name, err := requireAgentName(req.Name)
	if err != nil {
		return setup.PiAgentDetail{}, err
	}
	detail, err := setup.GetPiAgentDetail(name)
	if err != nil {
		return setup.PiAgentDetail{}, agentOperationError(err)
	}
	return *detail, nil
}

func (s *Service) AgentsCreate(ctx context.Context, req rpc.CustomizeAgentCreateParams) (rpc.CreatedResult, error) {
	if strings.TrimSpace(req.Content) == "" {
		return rpc.CreatedResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "content is required")
	}
	if err := setup.CreatePiAgent(
		req.Name,
		req.Description,
		req.Content,
		req.Model,
		req.Thinking,
		req.Tools,
	); err != nil {
		return rpc.CreatedResult{}, agentOperationError(err)
	}
	return rpc.CreatedResult{Created: true}, nil
}

func (s *Service) AgentsUpdate(ctx context.Context, req rpc.CustomizeAgentUpdateParams) (rpc.UpdatedResult, error) {
	if strings.TrimSpace(req.Content) == "" {
		return rpc.UpdatedResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "content is required")
	}
	if err := setup.UpdatePiAgent(req.Name, req.Content, req.ExpectedOriginalContent); err != nil {
		return rpc.UpdatedResult{}, agentOperationError(err)
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

func (s *Service) AgentsRemove(ctx context.Context, req rpc.CustomizeAgentNameParams) (rpc.RemovedResult, error) {
	name, err := requireAgentName(req.Name)
	if err != nil {
		return rpc.RemovedResult{}, err
	}
	if err := setup.RemovePiAgent(name); err != nil {
		return rpc.RemovedResult{}, agentOperationError(err)
	}
	return rpc.RemovedResult{Removed: true}, nil
}

func (s *Service) AgentsRestore(ctx context.Context, req rpc.CustomizeAgentNameParams) (rpc.RestoredResult, error) {
	name, err := requireAgentName(req.Name)
	if err != nil {
		return rpc.RestoredResult{}, err
	}
	if err := setup.RestorePiAgent(name); err != nil {
		return rpc.RestoredResult{}, agentOperationError(err)
	}
	return rpc.RestoredResult{Restored: true}, nil
}

func requireAgentName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", rpc.NewRPCError(rpc.CodeInvalidParams, "name is required")
	}
	return name, nil
}

// agentOperationError maps agentsetup validation errors to typed RPC errors;
// anything else is a server error.
func agentOperationError(err error) error {
	if errors.Is(err, setup.ErrInvalidAgentName) ||
		errors.Is(err, setup.ErrManagedAgentName) ||
		errors.Is(err, setup.ErrAgentAlreadyExists) ||
		errors.Is(err, setup.ErrAgentNotFound) ||
		errors.Is(err, setup.ErrOfficialAgentCannotBeRemoved) ||
		errors.Is(err, setup.ErrAgentNotManaged) ||
		errors.Is(err, setup.ErrInvalidAgentThinking) ||
		errors.Is(err, setup.ErrInvalidAgentDefinition) ||
		errors.Is(err, setup.ErrStaleAgentDefinition) {
		return rpc.NewRPCError(rpc.CodeInvalidParams, err.Error())
	}
	return rpc.NewRPCError(rpc.CodeServerError, err.Error())
}
