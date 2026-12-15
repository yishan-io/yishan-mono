package points

import (
	"context"
	"time"

	"github.com/rs/zerolog/log"
)

// busyRetry is how long an update waits for a running agent.
const busyRetry = time.Minute

// Quiet records that a chat has a new turn and updates its list once the chat
// has been quiet for the idle time; a later turn starts the wait again. It
// records how to read the chat and keeps how far it was read.
func (s *Service) Quiet(ctx context.Context, chat Chat) {
	if chat.SessionID == "" || !s.remember(ctx, chat) {
		return
	}
	s.after(chat.SessionID, s.deps.Idle)
}

// Refresh brings a chat's list up to date now, as when the user opens it.
// A chat read since its last turn is left as it is.
func (s *Service) Refresh(ctx context.Context, req RefreshParams) (ActionResult, error) {
	if req.SessionID == "" {
		return ActionResult{}, invalidParams("sessionId is required")
	}
	if _, known, err := s.deps.Store.Chat(ctx, req.SessionID); err != nil || !known {
		if err != nil {
			return ActionResult{}, err
		}
		chat, err := s.locate(ctx, req)
		if err != nil {
			return ActionResult{}, err
		}
		if !s.remember(ctx, chat) {
			return ActionResult{}, nil
		}
	}
	s.after(req.SessionID, 0)
	return ActionResult{}, nil
}

// locate works out how to read a chat the daemon has not seen.
func (s *Service) locate(ctx context.Context, req RefreshParams) (Chat, error) {
	chat := Chat{SessionID: req.SessionID, WorkspaceID: req.WorkspaceID, Agent: req.Agent}
	switch {
	case req.WorkspaceID == "":
		return Chat{}, invalidParams("workspaceId is required for a chat without points")
	case req.Agent == AgentYs:
		return chat, nil
	case req.Agent == AgentClaude:
		path, err := s.deps.Transcripts.ClaudePath(ctx, req.WorkspaceID, req.SessionID)
		chat.TranscriptPath = path
		return chat, err
	default:
		return Chat{}, invalidParams("agent must be ys or claude")
	}
}

// remember saves how to read a chat and keeps its mark; false when it could
// not be saved.
func (s *Service) remember(ctx context.Context, chat Chat) bool {
	known, found, err := s.deps.Store.Chat(ctx, chat.SessionID)
	if err == nil && found {
		chat.Mark, chat.ReadAt = known.Mark, known.ReadAt
		if chat.TranscriptPath == "" {
			chat.TranscriptPath = known.TranscriptPath
		}
	}
	if err == nil {
		err = s.deps.Store.SaveChat(ctx, chat)
	}
	if err != nil {
		log.Warn().Err(err).Str("session", chat.SessionID).Msg("points: chat not recorded")
		return false
	}
	return true
}

// after queues a chat's update once delay has passed without another call.
func (s *Service) after(sessionID string, delay time.Duration) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopped {
		return
	}
	if timer := s.timers[sessionID]; timer != nil {
		timer.Stop()
	}
	s.timers[sessionID] = time.AfterFunc(delay, func() { s.enqueue(sessionID) })
}

func (s *Service) enqueue(sessionID string) {
	s.mu.Lock()
	delete(s.timers, sessionID)
	if s.stopped || s.pending[sessionID] {
		s.mu.Unlock()
		return
	}
	s.pending[sessionID] = true
	s.mu.Unlock()
	select {
	case s.queue <- sessionID:
	default: // the queue is full: try again later
		s.mu.Lock()
		delete(s.pending, sessionID)
		s.mu.Unlock()
		s.after(sessionID, busyRetry)
	}
}

// work updates queued chats one at a time until ctx ends.
func (s *Service) work(ctx context.Context) {
	defer close(s.done)
	for {
		select {
		case <-ctx.Done():
			return
		case sessionID := <-s.queue:
			s.mu.Lock()
			delete(s.pending, sessionID)
			s.mu.Unlock()
			s.runUpdate(ctx, sessionID)
		}
	}
}

func (s *Service) runUpdate(ctx context.Context, sessionID string) {
	if s.deps.Busy != nil && s.deps.Busy(sessionID) {
		s.after(sessionID, busyRetry)
		return
	}
	chat, found, err := s.deps.Store.Chat(ctx, sessionID)
	if err != nil || !found {
		return
	}
	s.setUpdating(sessionID)
	defer s.setUpdating("")
	if err := s.update(ctx, chat); err != nil && ctx.Err() == nil {
		log.Warn().Err(err).Str("session", sessionID).Msg("points: list not updated")
	}
}

func (s *Service) setUpdating(sessionID string) {
	s.mu.Lock()
	previous := s.updating
	s.updating = sessionID
	s.mu.Unlock()
	if sessionID != "" {
		s.publish(sessionID)
	} else if previous != "" {
		s.publish(previous)
	}
}
