package home

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"time"
	"yishan/apps/cli/internal/rpc"
)

// ManagedCommandTimeout bounds Pi and npx package mutations.
const ManagedCommandTimeout = 10 * time.Minute

// skillRPC resolves the current workspace path when handling a request.
type skillRPC func() string

// registerSkillRPC binds the skill.* methods. No workspace root is supplied,
// so project skills are not listed over RPC.
func registerSkillRPC(router *rpc.Router) {
	var s skillRPC
	rpc.RegisterNoParams(router, rpc.MethodSkillList, s.List)
	rpc.Register(router, rpc.MethodSkillDetail, s.Detail)
	rpc.Register(router, rpc.MethodSkillAdd, s.Add)
	rpc.Register(router, rpc.MethodSkillRemove, s.Remove)
	rpc.Register(router, rpc.MethodSkillUpdate, s.Update)
	rpc.RegisterNoParams(router, rpc.MethodSkillUpdateAll, s.UpdateAll)
}

// SkillListResult preserves the skill-list envelope.
type SkillListResult struct {
	Skills []SkillInfo `json:"skills"`
}

func (s skillRPC) List(_ context.Context) (SkillListResult, error) {
	skills, err := ListSkills(s.activeWorkspaceRoot())
	if err != nil {
		return SkillListResult{}, fmt.Errorf("list skills: %w", err)
	}
	return SkillListResult{Skills: skills}, nil
}

func (s skillRPC) Detail(_ context.Context, req rpc.SkillNameParams) (SkillDetail, error) {
	name, err := requireSkillName(req.Name)
	if err != nil {
		return SkillDetail{}, err
	}
	detail, err := GetSkillDetail(name, s.activeWorkspaceRoot())
	if err != nil {
		return SkillDetail{}, rpc.NewError(rpc.CodeInvalidParams, err.Error())
	}
	return *detail, nil
}

func (s skillRPC) Add(ctx context.Context, req rpc.SkillSourceParams) (rpc.AddedResult, error) {
	source, err := requireSkillSource(req.Source)
	if err != nil {
		return rpc.AddedResult{}, err
	}
	commandCtx, cancel := context.WithTimeout(ctx, ManagedCommandTimeout)
	defer cancel()
	if err := AddSkill(commandCtx, source); err != nil {
		return rpc.AddedResult{}, rpc.NewError(rpc.CodeServerError, "add skill: "+err.Error())
	}
	return rpc.AddedResult{Added: true}, nil
}

// SkillRemove implements skill.remove with the desktop gating: only
// user-installed global skills (~/.agents/skills, CLI-managed) may be removed.
func (s skillRPC) Remove(ctx context.Context, req rpc.SkillNameParams) (rpc.RemovedResult, error) {
	name, err := requireSkillName(req.Name)
	if err != nil {
		return rpc.RemovedResult{}, err
	}
	if rejectErr := s.skillLifecycleTargetError(name); rejectErr != nil {
		return rpc.RemovedResult{}, rejectErr
	}
	commandCtx, cancel := context.WithTimeout(ctx, ManagedCommandTimeout)
	defer cancel()
	if err := RemoveSkill(commandCtx, name); err != nil {
		if errors.Is(err, ErrInvalidSkillName) {
			return rpc.RemovedResult{}, rpc.NewError(rpc.CodeInvalidParams, err.Error())
		}
		return rpc.RemovedResult{}, rpc.NewError(rpc.CodeServerError, "remove skill: "+err.Error())
	}
	return rpc.RemovedResult{Removed: true}, nil
}

func (s skillRPC) Update(ctx context.Context, req rpc.SkillNameParams) (rpc.UpdatedResult, error) {
	name, err := requireSkillName(req.Name)
	if err != nil {
		return rpc.UpdatedResult{}, err
	}
	if rejectErr := s.skillLifecycleTargetError(name); rejectErr != nil {
		return rpc.UpdatedResult{}, rejectErr
	}
	commandCtx, cancel := context.WithTimeout(ctx, ManagedCommandTimeout)
	defer cancel()
	if err := UpdateSkill(commandCtx, name); err != nil {
		return rpc.UpdatedResult{}, rpc.NewError(rpc.CodeServerError, "update skill: "+err.Error())
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

func (s skillRPC) UpdateAll(ctx context.Context) (rpc.UpdatedResult, error) {
	commandCtx, cancel := context.WithTimeout(ctx, ManagedCommandTimeout)
	defer cancel()
	if err := UpdateAllSkills(commandCtx); err != nil {
		return rpc.UpdatedResult{}, rpc.NewError(rpc.CodeServerError, "update all skills: "+err.Error())
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

func requireSkillName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", rpc.NewError(rpc.CodeInvalidParams, "name is required")
	}
	return name, nil
}

func requireSkillSource(source string) (string, error) {
	source = strings.TrimSpace(source)
	if source == "" {
		return "", rpc.NewError(rpc.CodeInvalidParams, "source is required")
	}
	return source, nil
}

// skillLifecycleTargetError returns a rejection reason when the skill name is
// not a valid update/remove target, mirroring the desktop gating: only
// user-installed global skills (~/.agents/skills, CLI-managed) may be updated
// or removed. Unknown names (not in the daemon list) are allowed through to
// the CLI/fallback handling.
func (s skillRPC) skillLifecycleTargetError(name string) error {
	info, err := GetSkillInfo(name, s.activeWorkspaceRoot())
	if err != nil {
		return nil
	}
	if info.Official {
		return rpc.NewError(
			rpc.CodeInvalidParams,
			"official skills ship inside Yishan packages and are updated via the extensions panel",
		)
	}
	if info.SourceKind != SkillSourceGlobal {
		return rpc.NewError(
			rpc.CodeInvalidParams,
			fmt.Sprintf("%s skills are managed by their source and cannot be updated or removed here", info.SourceKind),
		)
	}
	return nil
}

// activeWorkspaceRoot returns the worktree path of the workspace currently
// selected in the desktop, or "" when none is selected (used to surface
// project-level skills in the skill list).
func (s skillRPC) activeWorkspaceRoot() string {
	if s == nil {
		return ""
	}
	return s()
}
