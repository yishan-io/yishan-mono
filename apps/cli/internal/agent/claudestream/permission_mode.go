package claudestream

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// DefaultPermissionMode is the mode a new session starts in: Claude asks
// before it edits files or runs commands (design decision (a)).
const DefaultPermissionMode = "default"

// PermissionModes are the modes the chat offers. bypassPermissions is left
// out: the chat never skips the user's approval.
var PermissionModes = []string{DefaultPermissionMode, "acceptEdits", "plan"}

// ErrUnknownPermissionMode reports a mode the chat does not offer.
var ErrUnknownPermissionMode = errors.New("unknown permission mode")

// SetPermissionMode switches the session's permission mode. A running
// process switches at once; an idle-reaped one starts in it next time.
func (s *Session) SetPermissionMode(ctx context.Context, mode string) (string, error) {
	if !slices.Contains(PermissionModes, mode) {
		return "", fmt.Errorf("%w: %s", ErrUnknownPermissionMode, mode)
	}
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return "", ErrSessionClosed
	}
	proc := s.proc
	s.mu.Unlock()
	if proc != nil {
		reply, err := proc.request(ctx, map[string]any{"subtype": "set_permission_mode", "mode": mode})
		if err != nil && !errors.Is(err, errProcessExited) {
			return "", err
		}
		var applied struct {
			Mode string `json:"mode"`
		}
		if json.Unmarshal(reply, &applied) == nil && applied.Mode != "" {
			mode = applied.Mode
		}
	}
	s.deliverMu.Lock()
	defer s.deliverMu.Unlock()
	s.mu.Lock()
	events := s.setPermissionModeLocked(mode)
	listeners := s.listenersLocked()
	s.mu.Unlock()
	deliver(listeners, events...)
	return mode, nil
}

// setPermissionModeLocked records the mode Claude reports and returns the
// event that tells the chat, if the mode changed. Claude switches modes on
// its own too, for example when the user approves leaving plan mode.
func (s *Session) setPermissionModeLocked(mode string) []conversation.Event {
	if mode == "" || mode == s.state.PermissionMode {
		return nil
	}
	s.state.PermissionMode = mode
	return []conversation.Event{conversation.EventPermissionMode{Mode: mode}}
}
