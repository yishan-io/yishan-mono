package service

import (
	"context"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
)

// The agents an agentSession can run.
const (
	AgentYs     = "ys"
	AgentClaude = "claude"
)

// agentRuntime is what serves the calls every session kind supports: the ys
// agent's session, or a Claude Code session driven through stream-json. The
// other calls are the ys agent's only (requireYs).
type agentRuntime interface {
	prompt(ctx context.Context, req AgentSessionPromptParams) (string, error)
	abort(ctx context.Context) error
	messages(ctx context.Context, beforeEntryID string, limit int) (conversation.MessagePage, error)
	stats() SessionStats
	// stop ends the session; it reports whether it had to force it.
	stop() bool
	snapshot(id string) SessionSnapshot
	// setModel switches the model and reports it with model_changed.
	setModel(ctx context.Context, ref ModelRef) (ModelInfo, error)
	// setThinkingLevel returns the level in effect.
	setThinkingLevel(ctx context.Context, level string) (string, error)
	// compact runs a manual compaction and waits for it.
	compact(ctx context.Context, instructions string) (CompactionResult, error)
	// sideQuestion answers without adding to the conversation; onText gets
	// the text so far, if the agent tells it.
	sideQuestion(
		ctx context.Context, question string, earlier []sidequestion.Answered, onText func(string),
	) (string, error)
}

// runtime returns the session's runtime.
func (o *openSession) runtime() agentRuntime {
	switch {
	case o.claude != nil:
		return claudeRuntime{s: o.claude, events: o.events}
	case o.claudeChild != nil:
		return claudeChildRuntime{o.claudeChild}
	}
	return ysRuntime{o.session}
}

// agent names the session's agent.
func (o *openSession) agent() string {
	if o.claude != nil || o.claudeChild != nil {
		return AgentClaude
	}
	return AgentYs
}

// requireYs refuses a call the session's agent does not support.
func requireYs(open *openSession, method string) error {
	if open.session != nil {
		return nil
	}
	return NewAgentSessionError(rpc.CodeInvalidRequest, ReasonUnsupported,
		method+" is not supported in a Claude Code session")
}

type ysRuntime struct{ s *session.Session }

func (r ysRuntime) prompt(ctx context.Context, req AgentSessionPromptParams) (string, error) {
	delivery, ok := toDelivery(req.Delivery)
	if !ok {
		return "", invalidParams("unknown delivery: " + req.Delivery)
	}
	images := make([]session.Image, 0, len(req.Images))
	for _, image := range req.Images {
		images = append(images, session.Image{Data: image.Data, MimeType: image.MimeType})
	}
	disposition, err := r.s.Prompt(ctx, req.Text, session.PromptOptions{Delivery: delivery, Images: images})
	return string(disposition), toRPCError(err)
}

func (r ysRuntime) abort(ctx context.Context) error { return toRPCError(r.s.Abort(ctx)) }

func (r ysRuntime) messages(ctx context.Context, before string, limit int) (conversation.MessagePage, error) {
	page, err := r.s.Messages(ctx, before, limit)
	return page, toRPCError(err)
}

func (r ysRuntime) stats() SessionStats { return toStats(r.s.Stats()) }

func (r ysRuntime) stop() bool { return r.s.Stop().Forced }

func (r ysRuntime) setModel(_ context.Context, ref ModelRef) (ModelInfo, error) {
	model, err := r.s.SetModel(session.ModelRef{Provider: ref.Provider, ID: ref.ID})
	if err != nil {
		return ModelInfo{}, toRPCError(err)
	}
	return toModelInfo(model), nil
}

func (r ysRuntime) setThinkingLevel(_ context.Context, level string) (string, error) {
	level, err := r.s.SetThinkingLevel(level)
	return level, toRPCError(err)
}

func (r ysRuntime) compact(ctx context.Context, instructions string) (CompactionResult, error) {
	result, err := r.s.Compact(ctx, instructions)
	if err != nil {
		return CompactionResult{}, toRPCError(err)
	}
	return toCompactionResult(result), nil
}

func (r ysRuntime) snapshot(id string) SessionSnapshot {
	snapshot := toSnapshot(id, r.s.State())
	snapshot.Agent = AgentYs
	return snapshot
}

// claudeRuntime serves a Claude Code session. Its control calls announce
// their changes on events, which the CLI does not report itself.
type claudeRuntime struct {
	s      *claudestream.Session
	events *eventLog
}

// prompt sends input; Claude Code queues a prompt sent during a turn itself,
// so every delivery is accepted.
func (r claudeRuntime) prompt(ctx context.Context, req AgentSessionPromptParams) (string, error) {
	if _, ok := toDelivery(req.Delivery); !ok {
		return "", invalidParams("unknown delivery: " + req.Delivery)
	}
	images := make([]claudestream.Image, 0, len(req.Images))
	for _, image := range req.Images {
		images = append(images, claudestream.Image{Data: image.Data, MimeType: image.MimeType})
	}
	disposition, err := r.s.Prompt(ctx, req.Text, images)
	return disposition, claudeRPCError(err)
}

func (r claudeRuntime) abort(ctx context.Context) error { return claudeRPCError(r.s.Abort(ctx)) }

func (r claudeRuntime) messages(ctx context.Context, before string, limit int) (conversation.MessagePage, error) {
	page, err := r.s.Messages(ctx, before, limit)
	return page, claudeRPCError(err)
}

func (r claudeRuntime) stats() SessionStats {
	stats := r.s.Stats()
	usage := stats.Usage
	return toStats(session.Stats{
		Messages:     stats.UserMessages + stats.AssistantMessages,
		UserMessages: stats.UserMessages, AssistantMessages: stats.AssistantMessages, ToolCalls: stats.ToolCalls,
		Input: usage.Input, Output: usage.Output, CacheRead: usage.CacheRead, CacheWrite: usage.CacheWrite,
		TotalTokens: usage.TotalTokens, CostUSD: usage.CostUSD, ContextTokens: stats.ContextTokens,
	})
}

func (r claudeRuntime) stop() bool { return r.s.Stop() }
