package service

import (
	"context"
	"errors"
	"strings"
	"sync"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
)

// errScheduledStopped is a scheduled run whose session was stopped by
// someone else, such as its workspace closing.
var errScheduledStopped = errors.New("the session was stopped before the run finished")

// ScheduledRun is one run of a scheduled job by the Yishan agent.
type ScheduledRun struct {
	SessionID   string
	WorkspaceID string
	CWD         string
	// Automation is the name of the automation that runs.
	Automation string
	// Title names the session.
	Title  string
	Prompt string
	// Model is "provider/id"; empty, or one the agent cannot use, is the
	// default model.
	Model string
}

// ScheduledResult is what a scheduled run left: the text of its last reply,
// and its session when one was opened.
type ScheduledResult struct {
	SessionID string
	Reply     string
}

// RunScheduled runs a scheduled job's prompt in a new session and returns
// once the agent settles or ctx ends; either way the session is stopped and
// its transcript kept. Nobody is there to answer, so the session has no
// ask_user tool. A nil service (the agent is off) fails every run.
func (s *Service) RunScheduled(ctx context.Context, run ScheduledRun) (ScheduledResult, error) {
	if err := s.unavailable(); err != nil {
		return ScheduledResult{}, err
	}
	open, err := s.openScheduled(ctx, run)
	if err != nil {
		return ScheduledResult{}, err
	}
	defer s.stopScheduled(run.SessionID, open)
	watch := watchSettle(open.session)
	defer watch.stop()
	if _, err := open.session.Prompt(ctx, run.Prompt, session.PromptOptions{}); err != nil {
		return ScheduledResult{SessionID: run.SessionID}, err
	}
	if err := open.session.Rename(run.Title); err != nil {
		log.Warn().Err(err).Str("sessionId", run.SessionID).Msg("scheduled run: failed to name the session")
	}
	select {
	case <-watch.settled:
	case <-ctx.Done():
	}
	final, aborted := watch.result()
	result := ScheduledResult{SessionID: run.SessionID, Reply: conversation.TextOf(final)}
	if s.deps.BlockedWrites != nil {
		if blocked := s.deps.BlockedWrites(ctx, run.SessionID); blocked != "" {
			result.Reply = strings.TrimSpace(result.Reply + "\n\n" + blocked)
		}
	}
	switch {
	case ctx.Err() != nil:
		return result, ctx.Err()
	case aborted:
		return result, errScheduledStopped
	}
	return result, replyError(final)
}

// openScheduled opens the run's session with its model, or with the default
// one when the agent cannot use it, and tracks it.
func (s *Service) openScheduled(ctx context.Context, run ScheduledRun) (*openSession, error) {
	ws, err := s.deps.Workspaces.GetWorkspace(run.WorkspaceID)
	if err != nil {
		return nil, err
	}
	opts := session.OpenOptions{
		SessionID: run.SessionID, CWD: run.CWD, Scheduled: true,
		Scope: scope.Scope{
			WorkspaceID: ws.ID, ProjectID: ws.ProjectID, WorkspacePath: ws.Path, Automation: run.Automation,
		},
		SelfExtensions: s.runner.Extensions,
	}
	opened, err := s.openWithModel(ctx, opts, run.Model)
	if err != nil {
		return nil, err
	}
	events := newEventLog(run.SessionID, "", run.WorkspaceID, nil)
	if s.deps.Activity != nil {
		watcher := newRunWatcher(s.deps.Activity, "")
		watcher.scheduled = true
		events.observe(watcher.observe)
	}
	open := &openSession{
		session: opened, workspaceID: run.WorkspaceID, cwd: run.CWD, events: events, scheduled: scheduledRun,
	}
	open.unsubscribe = opened.Subscribe(func(event conversation.Event) { events.append(toWireEvent(event)) })
	if !s.trackUnlessClosing(run.SessionID, open) {
		opened.Stop()
		open.close("stopped")
		return nil, errors.New("workspace is closing: " + run.WorkspaceID)
	}
	return open, nil
}

func (s *Service) openWithModel(ctx context.Context, opts session.OpenOptions, model string) (*session.Session, error) {
	if provider, id, ok := strings.Cut(strings.TrimSpace(model), "/"); ok && provider != "" && id != "" {
		withModel := opts
		withModel.Model = session.ModelRef{Provider: provider, ID: id}
		opened, err := s.deps.Agent.Open(ctx, withModel)
		var notFound *session.ModelNotFoundError
		if !errors.As(err, &notFound) {
			return opened, err
		}
		log.Warn().Str("model", model).Msg("scheduled run: model unavailable, using the default model")
	}
	return s.deps.Agent.Open(ctx, opts)
}

// stopScheduled stops the run's session unless something else already did.
func (s *Service) stopScheduled(sessionID string, open *openSession) {
	open.session.Stop()
	s.untrack(sessionID, open)
	open.close("stopped")
}

// replyError is why the agent's last reply does not finish the run, or nil.
func replyError(final *conversation.Message) error {
	switch {
	case final == nil:
		return errors.New("the agent ended without replying")
	case final.StopReason == string(ai.StopReasonError) && final.ErrorMessage != "":
		return errors.New(final.ErrorMessage)
	case final.StopReason == string(ai.StopReasonError):
		return errors.New("the model provider failed")
	}
	return nil
}

// settleWatch records a session's last assistant message and closes settled
// when its run ends.
type settleWatch struct {
	mu          sync.Mutex
	final       *conversation.Message
	aborted     bool
	settled     chan struct{}
	settleOnce  sync.Once
	unsubscribe func()
}

// watchSettle subscribes before the prompt: a turn just accepted may not be
// running yet, so WaitForIdle could return early.
func watchSettle(opened *session.Session) *settleWatch {
	watch := &settleWatch{settled: make(chan struct{})}
	watch.unsubscribe = opened.Subscribe(func(event conversation.Event) {
		watch.mu.Lock()
		defer watch.mu.Unlock()
		switch event := event.(type) {
		case conversation.EventMessageEnd:
			if event.Message.Role == conversation.RoleAssistant {
				message := event.Message
				watch.final = &message
			}
		case conversation.EventAgentSettled:
			watch.aborted = event.Aborted
			watch.settleOnce.Do(func() { close(watch.settled) })
		}
	})
	return watch
}

func (w *settleWatch) stop() { w.unsubscribe() }

func (w *settleWatch) result() (*conversation.Message, bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.final, w.aborted
}
