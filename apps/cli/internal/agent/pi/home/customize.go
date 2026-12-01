package home

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/rpc"
)

// RegisterCustomizeRPC binds Pi home customization methods.
func RegisterCustomizeRPC(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodCustomizeToolsList, toolsList)
	rpc.RegisterNoParams(router, rpc.MethodCustomizeExtensionsList, extensionsList)
	rpc.Register(router, rpc.MethodCustomizeExtensionsInstall, extensionsInstall)
	rpc.Register(router, rpc.MethodCustomizeExtensionsRemove, extensionsRemove)
	rpc.Register(router, rpc.MethodCustomizeExtensionsUpdate, extensionsUpdate)
	rpc.RegisterNoParams(router, rpc.MethodCustomizeAgentsList, agentsList)
	rpc.Register(router, rpc.MethodCustomizeAgentsDetail, agentsDetail)
	rpc.Register(router, rpc.MethodCustomizeAgentsCreate, agentsCreate)
	rpc.Register(router, rpc.MethodCustomizeAgentsUpdate, agentsUpdate)
	rpc.Register(router, rpc.MethodCustomizeAgentsRemove, agentsRemove)
	rpc.Register(router, rpc.MethodCustomizeAgentsRestore, agentsRestore)
}

// PiToolsListResult preserves the tools-list envelope.
type PiToolsListResult struct {
	Tools []string `json:"tools"`
}

// PiExtensionsListResult preserves the extensions-list envelope.
type PiExtensionsListResult struct {
	Extensions []PiExtensionInfo `json:"extensions"`
}

// PiAgentsListResult preserves the agent-definitions list envelope.
type PiAgentsListResult struct {
	Agents []PiAgentInfo `json:"agents"`
}

func toolsList(ctx context.Context) (PiToolsListResult, error) {
	tools, err := ListPiTools(ctx)
	if err != nil {
		return PiToolsListResult{}, fmt.Errorf("list pi tools: %w", err)
	}
	return PiToolsListResult{Tools: tools}, nil
}

func extensionsList(ctx context.Context) (PiExtensionsListResult, error) {
	extensions, err := ListPiExtensions()
	if err != nil {
		return PiExtensionsListResult{}, fmt.Errorf("list pi extensions: %w", err)
	}
	CheckPiExtensionUpdates(ctx, extensions)
	return PiExtensionsListResult{Extensions: extensions}, nil
}

func extensionsInstall(
	ctx context.Context,
	req rpc.CustomizeExtensionSourceParams,
) (rpc.InstalledResult, error) {
	source, err := requireExtensionSource(req.Source)
	if err != nil {
		return rpc.InstalledResult{}, err
	}
	commandCtx, cancel := context.WithTimeout(ctx, ManagedCommandTimeout)
	defer cancel()
	if err := InstallPiExtension(commandCtx, source); err != nil {
		return rpc.InstalledResult{}, rpc.NewRPCError(rpc.CodeServerError, "install pi extension: "+err.Error())
	}
	return rpc.InstalledResult{Installed: true}, nil
}

// extensionsRemove implements customize.extensions.remove with the
// official-extension gating: official extensions are part of the managed base
// install that `yishan setup` restores, so they are updated through the panel
// but not removable.
func extensionsRemove(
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
	commandCtx, cancel := context.WithTimeout(ctx, ManagedCommandTimeout)
	defer cancel()
	if err := RemovePiExtension(commandCtx, source); err != nil {
		return rpc.RemovedResult{}, rpc.NewRPCError(rpc.CodeServerError, "remove pi extension: "+err.Error())
	}
	return rpc.RemovedResult{Removed: true}, nil
}

func extensionsUpdate(
	ctx context.Context,
	req rpc.CustomizeExtensionSourceParams,
) (rpc.UpdatedResult, error) {
	source, err := requireExtensionSource(req.Source)
	if err != nil {
		return rpc.UpdatedResult{}, err
	}
	commandCtx, cancel := context.WithTimeout(ctx, ManagedCommandTimeout)
	defer cancel()
	if err := UpdatePiExtension(commandCtx, source); err != nil {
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
	extensions, err := ListPiExtensions()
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

func agentsList(_ context.Context) (PiAgentsListResult, error) {
	agents, err := ListPiAgents()
	if err != nil {
		return PiAgentsListResult{}, fmt.Errorf("list pi agents: %w", err)
	}
	return PiAgentsListResult{Agents: agents}, nil
}

func agentsDetail(_ context.Context, req rpc.CustomizeAgentNameParams) (PiAgentDetail, error) {
	name, err := requireAgentName(req.Name)
	if err != nil {
		return PiAgentDetail{}, err
	}
	detail, err := GetPiAgentDetail(name)
	if err != nil {
		return PiAgentDetail{}, agentOperationError(err)
	}
	return *detail, nil
}

func agentsCreate(_ context.Context, req rpc.CustomizeAgentCreateParams) (rpc.CreatedResult, error) {
	if strings.TrimSpace(req.Content) == "" {
		return rpc.CreatedResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "content is required")
	}
	if err := CreatePiAgent(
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

func agentsUpdate(_ context.Context, req rpc.CustomizeAgentUpdateParams) (rpc.UpdatedResult, error) {
	if strings.TrimSpace(req.Content) == "" {
		return rpc.UpdatedResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "content is required")
	}
	if err := UpdatePiAgent(req.Name, req.Content, req.ExpectedOriginalContent); err != nil {
		return rpc.UpdatedResult{}, agentOperationError(err)
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

func agentsRemove(_ context.Context, req rpc.CustomizeAgentNameParams) (rpc.RemovedResult, error) {
	name, err := requireAgentName(req.Name)
	if err != nil {
		return rpc.RemovedResult{}, err
	}
	if err := RemovePiAgent(name); err != nil {
		return rpc.RemovedResult{}, agentOperationError(err)
	}
	return rpc.RemovedResult{Removed: true}, nil
}

func agentsRestore(_ context.Context, req rpc.CustomizeAgentNameParams) (rpc.RestoredResult, error) {
	name, err := requireAgentName(req.Name)
	if err != nil {
		return rpc.RestoredResult{}, err
	}
	if err := RestorePiAgent(name); err != nil {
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

// agentOperationError maps validation errors to invalid params and other errors to server errors.
func agentOperationError(err error) error {
	if errors.Is(err, ErrInvalidAgentName) ||
		errors.Is(err, ErrManagedAgentName) ||
		errors.Is(err, ErrAgentAlreadyExists) ||
		errors.Is(err, ErrAgentNotFound) ||
		errors.Is(err, ErrOfficialAgentCannotBeRemoved) ||
		errors.Is(err, ErrAgentNotManaged) ||
		errors.Is(err, ErrInvalidAgentThinking) ||
		errors.Is(err, ErrInvalidAgentDefinition) ||
		errors.Is(err, ErrStaleAgentDefinition) {
		return rpc.NewRPCError(rpc.CodeInvalidParams, err.Error())
	}
	return rpc.NewRPCError(rpc.CodeServerError, err.Error())
}
