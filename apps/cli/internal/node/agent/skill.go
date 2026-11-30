package agent

import (
	"context"
	"errors"
	"fmt"
	"strings"

	setup "yishan/apps/cli/internal/agent/setup"
	"yishan/apps/cli/internal/rpc"
)

// SkillListResult preserves the skill-list envelope.
type SkillListResult struct {
	Skills []setup.SkillInfo `json:"skills"`
}

func (s *Service) List(ctx context.Context) (SkillListResult, error) {
	skills, err := setup.ListSkills(s.activeWorkspaceRoot())
	if err != nil {
		return SkillListResult{}, fmt.Errorf("list skills: %w", err)
	}
	return SkillListResult{Skills: skills}, nil
}

func (s *Service) Detail(ctx context.Context, req rpc.SkillNameParams) (setup.SkillDetail, error) {
	name, err := requireSkillName(req.Name)
	if err != nil {
		return setup.SkillDetail{}, err
	}
	detail, err := setup.GetSkillDetail(name, s.activeWorkspaceRoot())
	if err != nil {
		return setup.SkillDetail{}, rpc.NewRPCError(rpc.CodeInvalidParams, err.Error())
	}
	return *detail, nil
}

func (s *Service) Add(ctx context.Context, req rpc.SkillSourceParams) (rpc.AddedResult, error) {
	source, err := requireSkillSource(req.Source)
	if err != nil {
		return rpc.AddedResult{}, err
	}
	commandCtx, cancel := context.WithTimeout(ctx, managedCommandTimeout)
	defer cancel()
	if err := setup.AddSkill(commandCtx, source); err != nil {
		return rpc.AddedResult{}, rpc.NewRPCError(rpc.CodeServerError, "add skill: "+err.Error())
	}
	return rpc.AddedResult{Added: true}, nil
}

// SkillRemove implements skill.remove with the desktop gating: only
// user-installed global skills (~/.agents/skills, CLI-managed) may be removed.
func (s *Service) Remove(ctx context.Context, req rpc.SkillNameParams) (rpc.RemovedResult, error) {
	name, err := requireSkillName(req.Name)
	if err != nil {
		return rpc.RemovedResult{}, err
	}
	if rejectErr := s.skillLifecycleTargetError(name); rejectErr != nil {
		return rpc.RemovedResult{}, rejectErr
	}
	commandCtx, cancel := context.WithTimeout(ctx, managedCommandTimeout)
	defer cancel()
	if err := setup.RemoveSkill(commandCtx, name); err != nil {
		if errors.Is(err, setup.ErrInvalidSkillName) {
			return rpc.RemovedResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, err.Error())
		}
		return rpc.RemovedResult{}, rpc.NewRPCError(rpc.CodeServerError, "remove skill: "+err.Error())
	}
	return rpc.RemovedResult{Removed: true}, nil
}

func (s *Service) Update(ctx context.Context, req rpc.SkillNameParams) (rpc.UpdatedResult, error) {
	name, err := requireSkillName(req.Name)
	if err != nil {
		return rpc.UpdatedResult{}, err
	}
	if rejectErr := s.skillLifecycleTargetError(name); rejectErr != nil {
		return rpc.UpdatedResult{}, rejectErr
	}
	commandCtx, cancel := context.WithTimeout(ctx, managedCommandTimeout)
	defer cancel()
	if err := setup.UpdateSkill(commandCtx, name); err != nil {
		return rpc.UpdatedResult{}, rpc.NewRPCError(rpc.CodeServerError, "update skill: "+err.Error())
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

func (s *Service) UpdateAll(ctx context.Context) (rpc.UpdatedResult, error) {
	commandCtx, cancel := context.WithTimeout(ctx, managedCommandTimeout)
	defer cancel()
	if err := setup.UpdateAllSkills(commandCtx); err != nil {
		return rpc.UpdatedResult{}, rpc.NewRPCError(rpc.CodeServerError, "update all skills: "+err.Error())
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

func requireSkillName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", rpc.NewRPCError(rpc.CodeInvalidParams, "name is required")
	}
	return name, nil
}

func requireSkillSource(source string) (string, error) {
	source = strings.TrimSpace(source)
	if source == "" {
		return "", rpc.NewRPCError(rpc.CodeInvalidParams, "source is required")
	}
	return source, nil
}

// skillLifecycleTargetError returns a rejection reason when the skill name is
// not a valid update/remove target, mirroring the desktop gating: only
// user-installed global skills (~/.agents/skills, CLI-managed) may be updated
// or removed. Unknown names (not in the daemon list) are allowed through to
// the CLI/fallback handling.
func (s *Service) skillLifecycleTargetError(name string) error {
	info, err := setup.GetSkillInfo(name, s.activeWorkspaceRoot())
	if err != nil {
		return nil
	}
	if info.Official {
		return rpc.NewRPCError(
			rpc.CodeInvalidParams,
			"official skills ship inside Yishan packages and are updated via the extensions panel",
		)
	}
	if info.SourceKind != setup.SkillSourceGlobal {
		return rpc.NewRPCError(
			rpc.CodeInvalidParams,
			fmt.Sprintf("%s skills are managed by their source and cannot be updated or removed here", info.SourceKind),
		)
	}
	return nil
}

// activeWorkspaceRoot returns the worktree path of the workspace currently
// selected in the desktop, or "" when none is selected (used to surface
// project-level skills in the skill list).
func (s *Service) activeWorkspaceRoot() string {
	workspaceID := s.deps.ContextStore.GetState().ActiveWorkspaceID
	if workspaceID == "" {
		return ""
	}
	ws, err := s.deps.Workspace.GetWorkspace(workspaceID)
	if err != nil {
		return ""
	}
	return ws.Path
}
