package sidequestion

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/rs/zerolog/log"
)

// saveTimeout bounds writing an answer, which outlives its ask.
const saveTimeout = 10 * time.Second

// errCancelled is why the user's cancel ended an ask.
var errCancelled = errors.New("the side question was cancelled")

// run stores a new running exchange of item with save and asks it in the
// background. item holds the exchanges before it.
func (s *Service) run(item Item, exchange Exchange, save func() error) (Item, error) {
	ctx, err := s.begin(item.ID)
	if err != nil {
		return Item{}, err
	}
	if err := save(); err != nil {
		s.end(item.ID)
		s.asks.Done()
		return Item{}, err
	}
	earlier := answered(item.Exchanges)
	item.Exchanges = append(append([]Exchange{}, item.Exchanges...), exchange)
	s.publish(item)
	go func() {
		defer s.asks.Done()
		s.answer(ctx, item, exchange, earlier)
	}()
	return item, nil
}

// begin claims item, so it waits for one answer at a time. The caller ends
// the claim with end and asks.Done.
func (s *Service) begin(itemID string) (context.Context, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopped {
		return nil, ErrInterrupted
	}
	if _, isRunning := s.running[itemID]; isRunning {
		return nil, invalidParams("the side question is still waiting for its answer")
	}
	if len(s.running) >= maxRunning {
		return nil, invalidParams("too many side questions are waiting for an answer")
	}
	ctx, cancel := context.WithCancelCause(context.Background())
	s.running[itemID] = &runningAsk{cancel: cancel}
	s.asks.Add(1)
	return ctx, nil
}

func (s *Service) end(itemID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ask, ok := s.running[itemID]; ok {
		ask.cancel(nil)
		delete(s.running, itemID)
	}
}

func (s *Service) stopAsk(itemID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ask, ok := s.running[itemID]; ok {
		ask.cancel(errCancelled)
	}
}

func (s *Service) answer(ctx context.Context, item Item, exchange Exchange, earlier []Answered) {
	askCtx, cancel := context.WithTimeout(ctx, answerTimeout)
	defer cancel()
	prompt := buildPrompt(exchange.Question, item.Quote)
	answer, err := s.deps.Chats.AnswerSideQuestion(askCtx, item.SessionID, prompt, earlier, func(text string) {
		s.progress(item, exchange.ID, text)
	})
	settle(&exchange, answer, err, context.Cause(ctx))
	if err != nil && exchange.State == StateFailed {
		log.Debug().Err(err).Str("sessionId", item.SessionID).Msg("side question failed")
	}
	saveCtx, cancelSave := context.WithTimeout(context.Background(), saveTimeout)
	defer cancelSave()
	found, err := s.deps.Store.SaveExchange(saveCtx, exchange)
	if err != nil {
		log.Error().Err(err).Str("sessionId", item.SessionID).Msg("save side question answer")
	}
	s.end(item.ID)
	if found { // not deleted meanwhile
		s.publish(item)
	}
}

// settle writes how an ask ended into exchange. stoppedBy is why the service
// ended it; nil when it did not.
func settle(exchange *Exchange, answer string, err, stoppedBy error) {
	exchange.FinishedAt = time.Now().UnixMilli()
	switch {
	case err == nil:
		exchange.State, exchange.Answer = StateDone, answer
		return
	case errors.Is(stoppedBy, errCancelled):
		exchange.State = StateCancelled
		return
	}
	exchange.State, exchange.Failure = StateFailed, FailureError
	switch {
	case errors.Is(stoppedBy, ErrInterrupted), errors.Is(err, ErrInterrupted):
		exchange.Failure = FailureInterrupted
	case errors.Is(err, ErrUnsupported):
		exchange.Failure = FailureUnsupported
	case errors.Is(err, context.DeadlineExceeded):
		exchange.ErrorMessage = fmt.Sprintf("no answer within %s", answerTimeout)
		return
	}
	exchange.ErrorMessage = err.Error()
}

// Shutdown ends the running asks as interrupted and waits until they are saved.
func (s *Service) Shutdown() {
	s.mu.Lock()
	s.stopped = true
	for _, ask := range s.running {
		ask.cancel(ErrInterrupted)
	}
	s.mu.Unlock()
	s.asks.Wait()
}
