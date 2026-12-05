package session

import (
	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/rs/zerolog/log"
)

// Message is a custom message delivered into the session: the model reads
// Content in its context, and the desktop renders it by Type from Details.
type Message struct {
	Type    string
	Content string
	Details any
}

// Deliver adds message to the conversation. While a turn runs it is queued
// after the turn; with wake set it then gets a turn of its own, and an idle
// session starts one at once. Without wake it only joins the context, read by
// the next turn. The turn runs in the background, bounded by the session's
// lifetime; its errors surface on the session's events.
func (s *Session) Deliver(message Message, wake bool) error {
	if err := s.checkOpen(); err != nil {
		return err
	}
	ref := extension.CustomMessageRef{
		CustomType: message.Type, Content: message.Content, Display: true, Details: message.Details,
	}
	opts := &extension.SendMessageOptions{TriggerTurn: &wake, DeliverAs: extension.DeliverAsFollowUp}
	if !wake {
		return guard("deliver", func() error { return s.inner.SendCustomMessage(s.runCtx, ref, opts) })
	}
	// A woken idle session runs its turn inside the call: run it apart.
	go func() {
		err := guard("deliver", func() error { return s.inner.SendCustomMessage(s.runCtx, ref, opts) })
		if panicErr := asPanic(err); panicErr != nil {
			s.failure.CompareAndSwap(nil, panicErr)
		}
		if err != nil && s.runCtx.Err() == nil {
			log.Warn().Err(err).Str("sessionId", s.id).Msg("ys session: could not deliver a message")
		}
	}()
	return nil
}
