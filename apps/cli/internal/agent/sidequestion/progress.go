package sidequestion

import (
	"context"
	"time"

	"yishan/apps/cli/internal/eventbus"
)

// progressInterval is the least time between two progress events of a
// question: each one carries the whole text so far.
const progressInterval = 100 * time.Millisecond

// runningAsk is a question that waits for its answer. Its text lives only
// here; the store gets the finished answer.
type runningAsk struct {
	cancel     context.CancelCauseFunc
	exchangeID string
	text       string
	// isScheduled is set while a progress event waits for its interval.
	isScheduled bool
	sentAt      time.Time
}

// progress keeps the text so far of a running question and tells the clients,
// at most once per interval.
func (s *Service) progress(item Item, exchangeID, text string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	ask, ok := s.running[item.ID]
	if !ok {
		return
	}
	ask.exchangeID, ask.text = exchangeID, text
	if ask.isScheduled {
		return
	}
	wait := progressInterval - time.Since(ask.sentAt)
	if wait <= 0 {
		s.sendProgressLocked(item, ask)
		return
	}
	ask.isScheduled = true
	time.AfterFunc(wait, func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		ask.isScheduled = false
		if s.running[item.ID] == ask { // it did not end meanwhile
			s.sendProgressLocked(item, ask)
		}
	})
}

// sendProgressLocked publishes under the lock, so no progress follows the
// event that says the question ended.
func (s *Service) sendProgressLocked(item Item, ask *runningAsk) {
	ask.sentAt = time.Now()
	s.deps.Events.Publish(eventbus.Event{Topic: eventbus.TopicSideQuestionProgress, Payload: Progress{
		SessionID: item.SessionID, SideQuestionID: item.ID, ExchangeID: ask.exchangeID, Text: ask.text,
	}})
}

// fillProgress puts the text so far into the running questions of items.
func (s *Service) fillProgress(items []Item) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, item := range items {
		ask, ok := s.running[item.ID]
		if !ok {
			continue
		}
		for i := range item.Exchanges {
			if exchange := &item.Exchanges[i]; exchange.ID == ask.exchangeID && exchange.State == StateRunning {
				exchange.Answer = ask.text
			}
		}
	}
}
