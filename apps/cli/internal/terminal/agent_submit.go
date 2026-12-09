package terminal

import (
	"io"
	"time"
)

// AgentTurn is where the agent in a terminal is in its turn, as its hook
// events tell: waiting for a prompt, working on one, or waiting for the user
// to answer it (a permission prompt, a question), where Enter would answer.
type AgentTurn int32

const (
	AgentIdle AgentTurn = iota
	AgentWorking
	AgentWaitingForUser
)

// SubmitOutcome is what SubmitToTab did with the text.
type SubmitOutcome string

const (
	// SubmitSent pasted the text and pressed Enter.
	SubmitSent SubmitOutcome = "sent"
	// SubmitQueued keeps the text until the agent's turn ends.
	SubmitQueued SubmitOutcome = "queued"
	// SubmitPasted pasted the text without Enter: the user typed text they
	// have not sent, which Enter would send with it.
	SubmitPasted SubmitOutcome = "pasted"
	// SubmitNoSession found no running session in the tab.
	SubmitNoSession SubmitOutcome = "none"
)

const (
	// enterDelay lets the program take the paste before Enter.
	enterDelay = 200 * time.Millisecond
	pasteStart = "\x1b[200~"
	pasteEnd   = "\x1b[201~"
)

// agentStatuses names each AgentTurn in session listings.
var agentStatuses = map[AgentTurn]string{
	AgentIdle:           "idle",
	AgentWorking:        "working",
	AgentWaitingForUser: "waiting",
}

// agentStatus is where the session's agent is in its turn; "" without an agent.
func (s *session) agentStatus() string {
	if s.currentAgentKind() == "" {
		return ""
	}
	return agentStatuses[AgentTurn(s.agentTurn.Load())]
}

// SetAgentTurnForTab records where the agent in a tab's sessions is in its
// turn; text queued for it is submitted once it waits for a prompt.
func (m *Manager) SetAgentTurnForTab(tabID string, turn AgentTurn) {
	if tabID == "" {
		return
	}
	for _, s := range m.tabSessions("", tabID) {
		s.agentTurn.Store(int32(turn))
		if turn == AgentWorking {
			// A turn starts when the prompt is sent: what was typed went with it.
			s.hasUnsentInput.Store(false)
		}
		if turn == AgentIdle {
			s.pendingMu.Lock()
			text := s.pending
			s.pending = ""
			s.pendingMu.Unlock()
			if text != "" {
				_, _ = s.submit(text)
			}
		}
	}
}

// SubmitToTab sends text to the agent in a workspace's terminal tab as a
// prompt: now when it waits for one, else once its turn ends. Enter is
// pressed unless the user typed text there they have not sent; then the text
// is pasted for them to send.
func (m *Manager) SubmitToTab(workspaceID, tabID, text string) (SubmitOutcome, error) {
	if tabID == "" {
		return SubmitNoSession, nil
	}
	sessions := m.tabSessions(workspaceID, tabID)
	if len(sessions) == 0 {
		return SubmitNoSession, nil
	}
	s := sessions[0]
	if AgentTurn(s.agentTurn.Load()) != AgentIdle {
		s.pendingMu.Lock()
		s.pending = text
		s.pendingMu.Unlock()
		return SubmitQueued, nil
	}
	return s.submit(text)
}

// tabSessions lists the running sessions of a tab, of a workspace unless
// workspaceID is empty.
func (m *Manager) tabSessions(workspaceID, tabID string) []*session {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var found []*session
	for _, s := range m.sessions {
		if s.tabID == tabID && (workspaceID == "" || s.workspaceID == workspaceID) && s.running.Load() {
			found = append(found, s)
		}
	}
	return found
}

// submit pastes text, then presses Enter unless the user typed text they
// have not sent.
func (s *session) submit(text string) (SubmitOutcome, error) {
	if _, err := io.WriteString(s.pty, pasteStart+text+pasteEnd); err != nil {
		return "", err
	}
	if s.hasUnsentInput.Load() {
		return SubmitPasted, nil
	}
	time.AfterFunc(enterDelay, func() {
		if s.running.Load() {
			_, _ = io.WriteString(s.pty, "\r")
		}
	})
	return SubmitSent, nil
}

// noteInput follows whether the user's input left text unsent: typed text
// leaves some, Enter sends it, Ctrl+C and Ctrl+U clear it. Escape sequences
// are not typing: the terminal answers queries and reports focus with them,
// and keys such as arrows send them.
func (s *session) noteInput(data []byte) {
	for index := 0; index < len(data); index++ {
		switch b := data[index]; {
		case b == 0x1b:
			index = skipEscapeSequence(data, index)
		case b == '\r' || b == '\n' || b == 0x03 || b == 0x15:
			s.hasUnsentInput.Store(false)
		case b >= 0x20 && b != 0x7f:
			s.hasUnsentInput.Store(true)
		}
	}
}

// skipEscapeSequence returns the index of the last byte of the escape
// sequence starting at start: CSI (ESC [ ... final), OSC (ESC ] ... BEL or
// ESC \\), or ESC and one more byte.
func skipEscapeSequence(data []byte, start int) int {
	if start+1 >= len(data) {
		return start
	}
	switch data[start+1] {
	case '[':
		for index := start + 2; index < len(data); index++ {
			if data[index] >= 0x40 && data[index] <= 0x7e {
				return index
			}
		}
		return len(data) - 1
	case ']':
		for index := start + 2; index < len(data); index++ {
			if data[index] == 0x07 {
				return index
			}
			if data[index] == 0x1b && index+1 < len(data) && data[index+1] == '\\' {
				return index + 1
			}
		}
		return len(data) - 1
	default:
		return start + 1
	}
}
