package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// errUIRequestExpired is returned by respond for a request that is not
// pending: unknown, already answered, timed out or released by an abort.
var errUIRequestExpired = errors.New("ui request is no longer pending")

// errUIAnswersIncomplete is returned by respond when the answers do not match
// the questions; the request stays pending.
var errUIAnswersIncomplete = errors.New("the answers do not match the questions")

// uiPort is one session's ui.Port: what is asked at once, a question or a set
// of them, becomes one ui_request event and waits for agentSession.respondUi.
// Whoever removes a pending request first, the answer or the timeout and
// cancellation, decides its outcome, so each request ends exactly once with a
// ui_request_end event.
type uiPort struct {
	events *eventLog

	mu      sync.Mutex
	pending map[string]*pendingRequest
	order   []string // pending request ids, oldest first
}

type pendingRequest struct {
	request   UIRequest
	questions []ui.Question
	answers   chan []ui.Answer // buffered: respond never blocks
}

var _ ui.Port = (*uiPort)(nil)

func newUIPort(events *eventLog) *uiPort {
	return &uiPort{events: events, pending: map[string]*pendingRequest{}}
}

// Ask publishes the questions and waits for their answers, a timeout or ctx.
func (p *uiPort) Ask(ctx context.Context, questions ...ui.Question) ([]ui.Answer, error) {
	return p.ask(ctx, questions, nil)
}

// ask publishes questions, from a subagent when origin names one.
func (p *uiPort) ask(ctx context.Context, questions []ui.Question, origin *UIRequestOrigin) ([]ui.Answer, error) {
	if len(questions) == 0 {
		return nil, nil
	}
	request := toUIRequest(questions, origin)
	pending := &pendingRequest{request: request, questions: questions, answers: make(chan []ui.Answer, 1)}
	p.add(pending)
	p.events.append(UIRequestEvent{Request: request})
	var timeout <-chan time.Time
	if request.TimeoutMs > 0 {
		timer := time.NewTimer(questions[0].Timeout)
		defer timer.Stop()
		timeout = timer.C
	}
	select {
	case answers := <-pending.answers:
		p.end(request.RequestID, outcomeOf(answers))
		return answers, nil
	case <-timeout:
		return p.release(pending, "expired", dismissed(questions), nil)
	case <-ctx.Done():
		return p.release(pending, "cancelled", nil, ctx.Err())
	}
}

// release ends a request that timed out or was cancelled, unless a response
// claimed it first, in which case the response wins.
func (p *uiPort) release(
	pending *pendingRequest, outcome string, answers []ui.Answer, err error,
) ([]ui.Answer, error) {
	if !p.claim(pending.request.RequestID) {
		claimed := <-pending.answers // respond claimed it and has sent, or is about to
		p.end(pending.request.RequestID, outcomeOf(claimed))
		return claimed, nil
	}
	p.end(pending.request.RequestID, outcome)
	return answers, err
}

// respond answers a pending request with one answer per question. A first
// answer that is Cancelled dismisses the whole request. Answers that do not
// match the questions are refused and leave the request pending.
func (p *uiPort) respond(requestID string, answers []ui.Answer) error {
	pending, err := p.claimFor(requestID, answers)
	if err != nil {
		return err
	}
	if answers[0].Cancelled {
		answers = dismissed(pending.questions)
	}
	pending.answers <- answers
	return nil
}

// claimFor removes the request if it is pending and answers fit it.
func (p *uiPort) claimFor(requestID string, answers []ui.Answer) (*pendingRequest, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	pending, ok := p.pending[requestID]
	if !ok {
		return nil, errUIRequestExpired
	}
	if err := checkAnswers(pending.questions, answers); err != nil {
		return nil, err
	}
	p.removeLocked(requestID)
	return pending, nil
}

// checkAnswers says whether answers fit the questions. In a set every question
// needs an answer; a question asked alone leaves an empty answer to its asker.
func checkAnswers(questions []ui.Question, answers []ui.Answer) error {
	if len(answers) > 0 && answers[0].Cancelled {
		return nil
	}
	if len(answers) != len(questions) {
		return fmt.Errorf("%w: %d answers for %d questions", errUIAnswersIncomplete, len(answers), len(questions))
	}
	if len(questions) == 1 {
		return nil
	}
	for i, answer := range answers {
		if !isAnswered(questions[i], answer) {
			return fmt.Errorf("%w: question %d has no answer", errUIAnswersIncomplete, i+1)
		}
	}
	return nil
}

func isAnswered(question ui.Question, answer ui.Answer) bool {
	if answer.Cancelled {
		return false
	}
	hasText := strings.TrimSpace(answer.Text) != ""
	switch question.Kind {
	case ui.KindConfirm:
		return true
	case ui.KindText:
		return hasText
	default:
		return len(answer.Selections) > 0 || (question.AllowFreeform && hasText)
	}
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

func (c childPort) Ask(ctx context.Context, questions ...ui.Question) ([]ui.Answer, error) {
	origin := c.origin
	return c.parent.ask(ctx, questions, &origin)
}

func (c childPort) Notify(message string, level ui.Level) {
	c.parent.Notify(c.origin.Role+": "+message, level)
}

// oldestPending returns the oldest unanswered request, for snapshots.
func (p *uiPort) oldestPending() *UIRequest {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.order) == 0 {
		return nil
	}
	request := p.pending[p.order[0]].request
	return &request
}

func (p *uiPort) add(pending *pendingRequest) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.pending[pending.request.RequestID] = pending
	p.order = append(p.order, pending.request.RequestID)
}

// claim removes requestID if it is still pending and reports whether it was.
// hasPending reports whether a question waits for the user.
func (p *uiPort) hasPending() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return len(p.pending) > 0
}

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

func outcomeOf(answers []ui.Answer) string {
	if answers[0].Cancelled {
		return "cancelled"
	}
	return "answered"
}

// dismissed is what Ask returns when the user answers none of the questions.
func dismissed(questions []ui.Question) []ui.Answer {
	answers := make([]ui.Answer, len(questions))
	for i := range answers {
		answers[i].Cancelled = true
	}
	return answers
}

func toUIRequest(questions []ui.Question, origin *UIRequestOrigin) UIRequest {
	request := UIRequest{RequestID: uuid.NewString(), Question: toWireQuestion(questions[0]), Origin: origin}
	for _, question := range questions[1:] {
		request.More = append(request.More, toWireQuestion(question))
	}
	if len(questions) == 1 {
		request.TimeoutMs = questions[0].Timeout.Milliseconds()
	}
	return request
}

func toWireQuestion(question ui.Question) UIQuestion {
	options := make([]UIQuestionOption, 0, len(question.Options))
	for _, option := range question.Options {
		options = append(options, UIQuestionOption{Title: option.Title, Description: option.Description})
	}
	return UIQuestion{Kind: string(question.Kind), Text: question.Text, Context: question.Context, Options: options,
		AllowMultiple: question.AllowMultiple, AllowFreeform: question.AllowFreeform, Placeholder: question.Placeholder}
}

func toUIAnswers(req AgentSessionRespondUIParams) []ui.Answer {
	answers := []ui.Answer{toUIAnswer(req.Answer)}
	for _, answer := range req.MoreAnswers {
		answers = append(answers, toUIAnswer(answer))
	}
	return answers
}

func toUIAnswer(answer UIAnswer) ui.Answer {
	return ui.Answer{
		Selections: answer.Selections,
		Text:       answer.Text,
		Confirmed:  answer.Confirmed,
		Cancelled:  answer.Cancelled,
	}
}
