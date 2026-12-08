package recent

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/rpc"
)

// RecentSessionListParams names the folder whose sessions to list and how many to return
// (DefaultLimit when zero).
type RecentSessionListParams struct {
	CWD   string `json:"cwd"`
	Limit int    `json:"limit,omitempty"`
}

// RecentSessionList is a folder's most recent sessions of every agent, most recent first.
type RecentSessionList struct {
	Sessions []RecentSession `json:"sessions"`
}

// Register binds the recent session list RPC.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodAgentListRecentSessions, s.listRPC, rpc.AllowRemote)
}

func (s *Service) listRPC(_ context.Context, req RecentSessionListParams) (RecentSessionList, error) {
	if strings.TrimSpace(req.CWD) == "" {
		return RecentSessionList{}, rpc.NewError(rpc.CodeInvalidParams, "cwd is required")
	}
	if req.Limit < 0 {
		return RecentSessionList{}, rpc.NewError(rpc.CodeInvalidParams, "limit must not be negative")
	}
	limit := req.Limit
	if limit == 0 {
		limit = DefaultLimit
	}
	sessions, err := s.List(req.CWD, min(limit, MaxLimit))
	if err != nil {
		return RecentSessionList{}, err
	}
	return RecentSessionList{Sessions: sessions}, nil
}
