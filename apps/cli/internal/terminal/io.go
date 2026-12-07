package terminal

import (
	"errors"
	"io"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/apperror"
)

func (m *Manager) Send(req SendRequest) (SendResponse, error) {
	s, err := m.session(req.SessionID)
	if err != nil {
		return SendResponse{}, err
	}

	if !s.running.Load() {
		return SendResponse{}, apperror.New(apperror.SessionInactive, "terminal session not running")
	}

	n, err := io.WriteString(s.pty, req.Input)
	if err != nil {
		return SendResponse{}, err
	}
	s.lastActivityUnixNano.Store(time.Now().UTC().UnixNano())
	if strings.ContainsRune(req.Input, rune(0x03)) {
		m.requestPortScanHint()
	}
	return SendResponse{Written: n}, nil
}

// SendRaw writes raw bytes directly to a PTY session without any
// string conversion. Used by the binary WebSocket fast-path.
func (m *Manager) SendRaw(sessionID string, data []byte) {
	s, err := m.session(sessionID)
	if err != nil {
		return
	}
	if !s.running.Load() {
		return
	}
	s.lastActivityUnixNano.Store(time.Now().UTC().UnixNano())
	for _, currentByte := range data {
		if currentByte == 0x03 {
			m.requestPortScanHint()
			break
		}
	}
	_, _ = s.pty.Write(data)
}

func (s *session) capture() {
	buf := make([]byte, 4096)
	for {
		n, err := s.pty.Read(buf)
		if n > 0 {
			s.lastActivityUnixNano.Store(time.Now().UTC().UnixNano())
			raw := make([]byte, n)
			copy(raw, buf[:n])
			s.recordOutput(raw)
			window := string(s.portScanTail) + string(raw)
			if outputMentionsPorts(window) {
				log.Debug().
					Str("sessionId", s.id).
					Bytes("chunk", raw).
					Msg("[ports] output matches port pattern, requesting scan hint")
				s.portHintFn()
			}
			combined := append(s.portScanTail, raw...)
			if len(combined) > portScanTailSize {
				combined = combined[len(combined)-portScanTailSize:]
			}
			s.portScanTail = combined
		}
		if err != nil {
			if errors.Is(err, io.EOF) {
				return
			}
			return
		}
	}
}

// recordOutput keeps output in the history and sends it to the subscribers.
func (s *session) recordOutput(chunk []byte) {
	s.streamMu.Lock()
	defer s.streamMu.Unlock()
	s.appendHistory(chunk)
	s.broadcast(Event{SessionID: s.id, Type: "output", RawChunk: chunk})
}

// recordExit sends the exit to the subscribers and ends their streams.
func (s *session) recordExit(exitCode int) {
	s.streamMu.Lock()
	defer s.streamMu.Unlock()
	s.broadcast(Event{SessionID: s.id, Type: "exit", ExitCode: &exitCode})
	s.closeSubscribers()
}

// endStreams ends the subscribers' streams without reporting an exit.
func (s *session) endStreams() {
	s.streamMu.Lock()
	defer s.streamMu.Unlock()
	s.closeSubscribers()
}

// appendHistory drops the oldest output once the history is full. The caller holds streamMu.
func (s *session) appendHistory(chunk []byte) {
	if len(chunk) > maxHistoryBytes {
		chunk = chunk[len(chunk)-maxHistoryBytes:]
	}
	if s.history.Len()+len(chunk) > maxHistoryBytes {
		// Drop down to half at once, so a full history is not moved on every chunk.
		keep := max(maxHistoryBytes/2-len(chunk), 0)
		s.history.Next(max(s.history.Len()-keep, 0))
		for s.history.Len() > 0 && !utf8.RuneStart(s.history.Bytes()[0]) {
			s.history.Next(1)
		}
	}
	_, _ = s.history.Write(chunk)
}

// broadcast sends an event to every subscriber. The caller holds streamMu.
func (s *session) broadcast(event Event) {
	for id, sub := range s.subs {
		select {
		case sub.events <- event:
		default:
			// Dropping one event would corrupt the screen. The stream ends instead, and the
			// subscriber starts again from the history.
			sub.isLagging.Store(true)
			delete(s.subs, id)
			close(sub.events)
		}
	}
}

// closeSubscribers ends every subscriber's stream. The caller holds streamMu.
func (s *session) closeSubscribers() {
	for id, sub := range s.subs {
		delete(s.subs, id)
		close(sub.events)
	}
}

// Bracketed paste: the program in the terminal takes the text as one paste,
// and no Enter sends it.
const (
	pasteStart = "\x1b[200~"
	pasteEnd   = "\x1b[201~"
)

// PasteToTab pastes text into the running session of a workspace's terminal
// tab without sending it, and reports whether there was one.
func (m *Manager) PasteToTab(workspaceID, tabID, text string) (bool, error) {
	if tabID == "" {
		return false, nil
	}
	m.mu.RLock()
	var target *session
	for _, s := range m.sessions {
		if s.tabID == tabID && s.workspaceID == workspaceID && s.running.Load() {
			target = s
			break
		}
	}
	m.mu.RUnlock()
	if target == nil {
		return false, nil
	}
	if _, err := m.Send(SendRequest{SessionID: target.id, Input: pasteStart + text + pasteEnd}); err != nil {
		return false, err
	}
	return true, nil
}
