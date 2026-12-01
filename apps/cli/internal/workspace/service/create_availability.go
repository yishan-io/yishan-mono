package service

import (
	"context"
	"fmt"
	"os"
	"strings"

	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/application"
	"yishan/apps/cli/internal/workspace/worktree"
)

func isLocalCreateAvailable(ctx context.Context, request workspace.CreateRequest) (bool, error) {
	paths, err := worktree.ResolveCreatePaths(worktree.CreateRequest{
		RepoKey: request.RepoKey, WorkspaceName: request.WorkspaceName, SourcePath: request.SourcePath,
	})
	if err != nil {
		return false, err
	}
	if _, err := os.Lstat(paths.WorktreePath); err == nil {
		return false, nil
	} else if !os.IsNotExist(err) {
		return false, fmt.Errorf("inspect worktree path: %w", err)
	}
	return !worktree.RefExists(ctx, paths.SourcePath, request.TargetBranch), nil
}

func (s *Service) reserveAvailableCreate(
	ctx context.Context,
	plan application.CreatePlan,
) (application.CreatePlan, error) {
	if plan.LocalCreate == nil {
		return plan, nil
	}
	s.createMu.Lock()
	defer s.createMu.Unlock()

	for suffix := 1; ; suffix++ {
		candidate := createCandidate(*plan.LocalCreate, suffix)
		if s.hasCreateReservation(candidate) {
			continue
		}
		available, err := isLocalCreateAvailable(ctx, candidate)
		if err != nil {
			return application.CreatePlan{}, err
		}
		if !available {
			continue
		}
		return s.reserveCreateCandidate(plan, candidate), nil
	}
}

func createCandidate(request workspace.CreateRequest, suffix int) workspace.CreateRequest {
	if suffix < 2 {
		return request
	}
	resolvedSuffix := fmt.Sprintf("-%d", suffix)
	request.WorkspaceName = strings.TrimSpace(request.WorkspaceName) + resolvedSuffix
	request.TargetBranch = strings.TrimSpace(request.TargetBranch) + resolvedSuffix
	return request
}

func (s *Service) hasCreateReservation(request workspace.CreateRequest) bool {
	_, hasName := s.reservedCreateNames[createNameReservationKey(request)]
	_, hasBranch := s.reservedCreateBranches[createBranchReservationKey(request)]
	return hasName || hasBranch
}

func (s *Service) reserveCreateCandidate(
	plan application.CreatePlan,
	request workspace.CreateRequest,
) application.CreatePlan {
	plan.LocalCreate = &request
	plan.StartedEvent.WorkspaceName = request.WorkspaceName
	plan.StartedEvent.Branch = request.TargetBranch
	if plan.Registration != nil {
		plan.Registration.Branch = request.TargetBranch
	}
	s.reservedCreateNames[createNameReservationKey(request)] = struct{}{}
	s.reservedCreateBranches[createBranchReservationKey(request)] = struct{}{}
	return plan
}

func (s *Service) releaseCreateReservation(plan application.CreatePlan) {
	if plan.LocalCreate == nil {
		return
	}
	s.createMu.Lock()
	defer s.createMu.Unlock()
	delete(s.reservedCreateNames, createNameReservationKey(*plan.LocalCreate))
	delete(s.reservedCreateBranches, createBranchReservationKey(*plan.LocalCreate))
}

func createNameReservationKey(request workspace.CreateRequest) string {
	return strings.TrimSpace(request.RepoKey) + "\x00" + strings.TrimSpace(request.WorkspaceName)
}

func createBranchReservationKey(request workspace.CreateRequest) string {
	return strings.TrimSpace(request.RepoKey) + "\x00" + strings.TrimSpace(request.TargetBranch)
}
