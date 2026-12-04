package extract

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// ClaudeParams asks for a Claude Code session to be read, from its Stop hook.
type ClaudeParams struct {
	SessionID      string `json:"sessionId"`
	TranscriptPath string `json:"transcriptPath"`
	ProjectID      string `json:"projectId,omitempty"`
	OrgID          string `json:"orgId,omitempty"`
}

// errUnavailable answers calls while extraction is not running.
var errUnavailable = rpc.NewError(rpc.CodeServerError, "memory extraction not available")

// Register binds memory.extract. A nil runner registers it for contract
// generation and answers "not available".
func (r *Runner) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodMemoryExtract, r.claudeRPC)
}

// claudeRPC schedules a Claude session; only a transcript under the user's
// ~/.claude/projects is read.
func (r *Runner) claudeRPC(_ context.Context, p ClaudeParams) (rpc.OKResult, error) {
	if r == nil {
		return rpc.OKResult{}, errUnavailable
	}
	if p.SessionID == "" || !ClaudeTranscriptAllowed(r.deps.HomeDir, p.TranscriptPath) {
		return rpc.OKResult{}, rpc.NewError(rpc.CodeInvalidParams,
			"sessionId and a transcriptPath under ~/.claude/projects are required")
	}
	r.Schedule(Job{
		Source: SourceClaude, Key: p.SessionID, TranscriptPath: p.TranscriptPath,
		ProjectID: p.ProjectID, OrgID: p.OrgID,
	})
	return rpc.OKResult{OK: true}, nil
}
