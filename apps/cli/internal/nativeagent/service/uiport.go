package service

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/google/uuid"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// errUIRequestExpired is returned by respond for a request that is not
// pending: unknown, already answered, timed out or released by an abort.
var errUIRequestExpired = errors.New("ui request is no longer pending")

// uiPort is one session's ui.Port: a question becomes a ui_request event and
// waits for agentSession.respondUi. Whoever removes a pending question first,
// the answer or the timeout and cancellation, decides its outcome, so each
// question ends exactly once with a ui_request_end event.
type uiPort struct {
	events *eventLog

	mu      sync.Mutex
	pending map[string]*pendingQuestion
	order   []string // pending request ids, oldest first
}

type pendingQuestion struct {
	request UIRequest
	answer  chan ui.Answer // buffered: respond never blocks
}

var _ ui.Port = (*uiPort)(nil)

func newUIPort(events *eventLog) *uiPort {
	return &uiPort{events: events, pending: map[string]*pendingQuestion{}}
}

// Ask publishes the question and waits for its answer, its timeout or ctx.
func (p *uiPort) Ask(ctx context.Context, question ui.Question) (ui.Answer, error) {
	return p.ask(ctx, question, nil)
}

// ask publishes a question, from a subagent when origin names one.
func (p *uiPort) ask(ctx context.Context, question ui.Question, origin *UIRequestOrigin) (ui.Answer, error) {
	request := UIRequest{
		RequestID: uuid.NewString(),
		Question:  toWireQuestion(question),
		TimeoutMs: question.Timeout.Milliseconds(),
		Origin:    origin,
	}
	pending := &pendingQuestion{request: request, answer: make(chan ui.Answer, 1)}
	p.add(pending)
	p.events.append(UIRequestEvent{Request: request})
	var timeout <-chan time.Time
	if question.Timeout > 0 {
		timer := time.NewTimer(question.Timeout)
		defer timer.Stop()
		timeout = timer.C
	}
	select {
	case answer := <-pending.answer:
		p.end(request.RequestID, outcomeOf(answer))
		return answer, nil
	case <-timeout:
		return p.release(pending, "expired", ui.Answer{Cancelled: true}, nil)
	case <-ctx.Done():
		return p.release(pending, "cancelled", ui.Answer{}, ctx.Err())
	}
}

// release ends a question that timed out or was cancelled, unless an answer
// claimed it first, in which case the answer wins.
func (p *uiPort) release(pending *pendingQuestion, outcome string, answer ui.Answer, err error) (ui.Answer, error) {
	if !p.claim(pending.request.RequestID) {
		claimed := <-pending.answer // respond claimed it and has sent, or is about to
		p.end(pending.request.RequestID, outcomeOf(claimed))
		return claimed, nil
	}
	p.end(pending.request.RequestID, outcome)
	return answer, err
}

// respond answers a pending question.
func (p *uiPort) respond(requestID string, answer ui.Answer) error {
	p.mu.Lock()
	pending, ok := p.pending[requestID]
	if ok {
		p.removeLocked(requestID)
	}
	p.mu.Unlock()
	if !ok {
		return errUIRequestExpired
	}
	pending.answer <- answer
	return nil
}

// Notify publishes a notice.
func (p *uiPort) Notify(message string, level ui.Level) {
	p.events.append(UINotifyEvent{Message: message, Level: string(level)})
}

// childPort is a subagent's ui.Port: its questions and notices appear in its
// parent's session, marked with where they come from, and the answer comes
// back through the parent's agentSession.respondUi.
type childPort struct {
	parent *uiPort
	origin UIRequestOrigin
}

func (c childPort) Ask(ctx context.Context, question ui.Question) (ui.Answer, error) {
	origin := c.origin
	return c.parent.ask(ctx, question, &origin)
}

func (c childPort) Notify(message string, level ui.Level) {
	c.parent.Notify(c.origin.Role+": "+message, level)
}

// oldestPending returns the oldest unanswered question, for snapshots.
func (p *uiPort) oldestPending() *UIRequest {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.order) == 0 {
		return nil
	}
	request := p.pending[p.order[0]].request
	return &request
}

func (p *uiPort) add(pending *pendingQuestion) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.pending[pending.request.RequestID] = pending
	p.order = append(p.order, pending.request.RequestID)
}

// claim removes requestID if it is still pending and reports whether it was.
func (p *uiPort) claim(requestID string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if _, ok := p.pending[requestID]; !ok {
		return false
	}
	p.removeLocked(requestID)
	return true
}

func (p *uiPort) removeLocked(requestID string) {
	delete(p.pending, requestID)
	for i, id := range p.order {
		if id == requestID {
			p.order = append(p.order[:i], p.order[i+1:]...)
			break
		}
	}
}

func (p *uiPort) end(requestID, outcome string) {
	p.events.append(UIRequestEndEvent{RequestID: requestID, Outcome: outcome})
}

func outcomeOf(answer ui.Answer) string {
	if answer.Cancelled {
		return "cancelled"
	}
	return "answered"
}

func toWireQuestion(question ui.Question) UIQuestion {
	options := make([]UIQuestionOption, 0, len(question.Options))
	for _, option := range question.Options {
		options = append(options, UIQuestionOption{Title: option.Title, Description: option.Description})
	}
	return UIQuestion{Kind: string(question.Kind), Text: question.Text, Context: question.Context, Options: options,
		AllowMultiple: question.AllowMultiple, AllowFreeform: question.AllowFreeform, Placeholder: question.Placeholder}
}

func toUIAnswer(answer UIAnswer) ui.Answer {
	return ui.Answer{
		Selections: answer.Selections,
		Text:       answer.Text,
		Confirmed:  answer.Confirmed,
		Cancelled:  answer.Cancelled,
	}
}
