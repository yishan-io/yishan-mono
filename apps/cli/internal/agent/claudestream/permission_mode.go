package claudestream

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// DefaultPermissionMode is Claude's own default: it asks before it edits
// files or runs commands. A new session starts in the mode the user set in
// Claude Code (design decision (a)), and in this one when that is
// bypassPermissions or Claude reports none.
const DefaultPermissionMode = "default"

// bypassPermissionsMode skips every ask; the chat never runs in it.
const bypassPermissionsMode = "bypassPermissions"

// PermissionModes are the modes the chat offers. bypassPermissions is left
// out: the chat never skips the user's approval.
var PermissionModes = []string{DefaultPermissionMode, "acceptEdits", "plan", "auto"}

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
		applied, err := requestMode(ctx, proc, mode)
		if err != nil && !errors.Is(err, errProcessExited) {
			return "", err
		}
		mode = applied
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

// startModeLocked settles the mode a new process runs in from the one
// initialize reports. A first start passes no --permission-mode, so Claude
// reports the user's own defaultMode; bypassPermissions is switched to
// default at once.
func (s *Session) startModeLocked(ctx context.Context, proc *process, reported string) error {
	if reported == bypassPermissionsMode {
		applied, err := requestMode(ctx, proc, DefaultPermissionMode)
		if err != nil {
			return fmt.Errorf("leave bypassPermissions: %w", err)
		}
		reported = applied
	}
	if reported != "" {
		s.state.PermissionMode = reported
	}
	if s.state.PermissionMode == "" {
		s.state.PermissionMode = DefaultPermissionMode
	}
	return nil
}

// requestMode sends set_permission_mode and returns the mode Claude applied,
// or the one asked for when the reply does not say.
func requestMode(ctx context.Context, proc *process, mode string) (string, error) {
	reply, err := proc.request(ctx, map[string]any{"subtype": "set_permission_mode", "mode": mode})
	if err != nil {
		return mode, err
	}
	var applied struct {
		Mode string `json:"mode"`
	}
	if json.Unmarshal(reply, &applied) == nil && applied.Mode != "" {
		return applied.Mode, nil
	}
	return mode, nil
}
