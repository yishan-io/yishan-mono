package session

import (
	"github.com/MichaelKinsy/PiG/agent"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// Subscribe delivers the session's events to listener in order: on the SDK's
// dispatching goroutine, or on a timer goroutine for a MessageEnd that had no
// event after it. listener must be quick, safe to call from either and must
// not call back into the session. A panic in listener is logged and
// swallowed. Events of a turn that Stop detached are dropped.
func (s *Session) Subscribe(listener func(conversation.Event)) (unsubscribe func()) {
	t := conversation.NewTranslator(s.id, listener, s.lastMessageEntryID)
	stop := s.inner.SubscribeFunc(func(event agent.AgentEvent) {
		if !s.detached.Load() {
			t.Handle(event)
		}
	})
	return func() {
		stop()
		t.Close()
	}
}

// lastMessageEntryID returns the id of the newest transcript entry when it
// holds the message just ended. Called once the SDK persisted the message; a
// message that is not persisted gets "".
func (s *Session) lastMessageEntryID(role conversation.Role) string {
	refs := s.inner.SessionManager().BranchRefs()
	for i := len(refs) - 1; i >= 0; i-- {
		ref := refs[i]
		if !conversation.IsTranscriptEntry(ref.Type) {
			continue
		}
		if conversation.EntryHoldsMessage(ref.Type, ref.Role, role) {
			return ref.ID
		}
		return ""
	}
	return ""
}
