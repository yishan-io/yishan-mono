package service

import (
	"context"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/delegation"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/nativeagent/ui"
	"yishan/apps/cli/internal/rpc"
)

// childInfo marks an open session as a subagent: whose it is, which run it
// works for and in which role. It does not change once the child is open.
type childInfo struct {
	parentID string
	runID    string
	role     string
}

// newRunner makes the service's subagent runner: it opens children through
// the service, so they are tracked like any session, and routes their
// questions to their parent.
func (s *Service) newRunner() *delegation.Runner {
	return delegation.NewRunner(delegation.Deps{
		Sessions: childOpener{s}, Roles: s.deps.Agent.Roles(), OnChange: s.runChanged, AskVia: s.askVia,
	})
}

// childOpener opens subagent sessions for the runner.
type childOpener struct{ s *Service }

// OpenChild opens the child and tracks it under its parent's workspace. Its
// events have no connection until the desktop attaches to it.
func (o childOpener) OpenChild(
	ctx context.Context, opts session.OpenOptions, run delegation.Start,
) (*session.Session, error) {
	s := o.s
	parent, err := s.lookup(opts.Child.ParentID)
	if err != nil {
		return nil, err
	}
	s.closeReadingChild(opts.SessionID)
	events := newEventLog(opts.SessionID, "", parent.workspaceID, nil)
	if s.deps.Activity != nil {
		events.observe(newRunWatcher(s.deps.Activity, opts.Child.ParentID).observe)
	}
	opened, err := s.deps.Agent.Open(ctx, opts)
	if err != nil {
		events.close()
		return nil, err
	}
	open := &openSession{
		session: opened, workspaceID: parent.workspaceID, cwd: opts.CWD, events: events,
		child: &childInfo{parentID: opts.Child.ParentID, runID: run.RunID, role: run.Role},
	}
	open.unsubscribe = opened.Subscribe(func(event conversation.Event) { events.append(toWireEvent(event)) })
	if !s.trackUnlessClosing(opts.SessionID, open) {
		opened.Stop()
		open.close("stopped")
		return nil, NewAgentSessionError(rpc.CodeSessionInactive, ReasonWorkspaceClosing,
			"workspace is closing: "+parent.workspaceID)
	}
	return opened, nil
}

// closeReadingChild closes the child opened for reading under id, if any: a
// run that continues it opens the session again to work in it.
func (s *Service) closeReadingChild(id string) {
	s.mu.Lock()
	open, ok := s.sessions[id]
	reading := ok && open.child != nil && !s.runner.Running(open.child.runID)
	if reading {
		delete(s.sessions, id)
	}
	s.mu.Unlock()
	if reading {
		open.runtime().stop()
		open.close("stopped")
	}
}

// askVia sends a child's questions to its parent's session, marked with the
// run they come from.
func (s *Service) askVia(parentID string, start delegation.Start) ui.Port {
	parent, err := s.lookup(parentID)
	if err != nil || parent.ui == nil {
		return nil
	}
	origin := UIRequestOrigin{ChildSessionID: start.ChildSessionID, RunID: start.RunID, Role: start.Role}
	return childPort{parent: parent.ui, origin: origin}
}

// runChanged shows a run's changes in its parent's events. A run that ended
// closed its child, which the service then stops tracking.
func (s *Service) runChanged(change delegation.RunChange) {
	if change.Result != nil {
		s.dropChild(change.ChildSessionID)
	}
	parent, err := s.lookup(change.ParentSessionID)
	if err != nil {
		return // the parent closed; its runs end with it
	}
	parent.events.append(subagentEvent(change))
}

func subagentEvent(change delegation.RunChange) SessionEvent {
	if result := change.Result; result != nil {
		return SubagentFinishedEvent{
			RunID: change.RunID, ChildSessionID: change.ChildSessionID, Role: change.Role,
			Status: string(result.Status), Cause: string(result.Cause), Usage: toWireRunUsage(result.Usage),
			Summary: result.Summary,
		}
	}
	return SubagentStartedEvent{
		RunID: change.RunID, ChildSessionID: change.ChildSessionID, Role: change.Role,
		Background: change.Background, Status: string(change.Status), Prompt: change.Prompt,
		ToolCallID: change.ToolCallID,
	}
}

// dropChild stops tracking a child whose run ended and ends its events.
func (s *Service) dropChild(childID string) {
	s.mu.Lock()
	open, ok := s.sessions[childID]
	if ok && open.child != nil {
		delete(s.sessions, childID)
	}
	s.mu.Unlock()
	if ok && open.child != nil {
		open.close("stopped")
	}
}

// stopRuns stops the runs of the parents among open, as when they close,
// and the children they had open for reading.
func (s *Service) stopRuns(open map[string]*openSession) {
	for id, entry := range open {
		if entry.child == nil {
			s.runner.StopParent(id, delegation.CauseParentClosed)
			s.stopIdleChildren(id)
		}
	}
}

func toWireRunUsage(usage *delegation.Usage) *Usage {
	if usage == nil {
		return nil
	}
	out := &Usage{
		Input: usage.Input, Output: usage.Output, CacheRead: usage.CacheRead, CacheWrite: usage.CacheWrite,
		TotalTokens: usage.TotalTokens,
	}
	if usage.CostUSD > 0 {
		cost := usage.CostUSD
		out.CostUSD = &cost
	}
	return out
}
