package relay

import (
	"context"
	"encoding/base64"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/rpc/relay/protocol"
)

const (
	// maxEventsInFlight bounds the webhook events one session handles at once.
	maxEventsInFlight = 32
	// eventTimeout is shorter than the 8 s the relay waits for an ack.
	eventTimeout = 7 * time.Second
)

// HookEvent is one webhook request the relay verified and forwarded.
type HookEvent struct {
	// ID is the relay's id of this delivery attempt.
	ID         string
	HookID     string
	Source     protocol.HookSource
	ReceivedAt string
	// Headers are the forwarded request headers, with lower-case names.
	Headers map[string]string
	Body    []byte
}

// EventHandler takes one webhook event and says what became of it; reason
// explains a rejection. After an error the event is not acked: the relay
// answers the sender 503, so it can try again. It must return when ctx ends.
type EventHandler func(ctx context.Context, event HookEvent) (
	status protocol.EventAckStatus, reason string, err error,
)

// handleEvent handles an event frame in the background, so a slow event
// never holds up the clients of the session.
func (s *session) handleEvent(ctx context.Context, payload []byte) {
	frame, err := protocol.DecodeEventFrame(payload)
	if err != nil {
		log.Warn().Err(err).Msg("relay: dropped invalid event frame")
		return
	}
	logger := log.With().Str("eventId", frame.ID).Str("hookId", frame.Event.HookID).Logger()
	if s.onEvent == nil {
		logger.Warn().Msg("relay: dropped a webhook event: nothing handles them")
		return
	}
	select {
	case s.eventSlots <- struct{}{}:
	default:
		logger.Warn().Msg("relay: dropped a webhook event: too many at once")
		return
	}
	s.events.Add(1)
	go func() {
		defer s.events.Done()
		defer func() { <-s.eventSlots }()
		eventCtx, cancel := context.WithTimeout(ctx, eventTimeout)
		defer cancel()
		status, reason, err := s.takeEvent(eventCtx, frame)
		if err != nil {
			logger.Warn().Err(err).Msg("relay: webhook event failed; not acked")
			return
		}
		if status == protocol.EventRejected {
			logger.Info().Str("reason", reason).Msg("relay: webhook event rejected")
		}
		if err := s.ackEvent(frame.ID, status, reason); err != nil {
			logger.Warn().Err(err).Msg("relay: webhook event ack failed")
		}
	}()
}

func (s *session) takeEvent(ctx context.Context, frame protocol.EventFrame) (protocol.EventAckStatus, string, error) {
	body, err := base64.StdEncoding.DecodeString(frame.Event.Body)
	if err != nil {
		return protocol.EventRejected, "unreadable body", nil
	}
	return s.onEvent(ctx, HookEvent{
		ID: frame.ID, HookID: frame.Event.HookID, Source: frame.Event.Source, ReceivedAt: frame.Event.ReceivedAt,
		Headers: frame.Event.Headers, Body: body,
	})
}

func (s *session) ackEvent(id string, status protocol.EventAckStatus, reason string) error {
	ack, err := protocol.EncodeEventAck(protocol.EventAck{ID: id, Status: status, Reason: reason})
	if err != nil {
		return err
	}
	return s.write(websocket.TextMessage, ack)
}
