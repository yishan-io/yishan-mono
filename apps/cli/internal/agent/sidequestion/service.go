package sidequestion

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/eventbus"
)

const (
	// maxRunning bounds the questions that wait for an answer at once.
	maxRunning = 8
	// answerTimeout bounds one answer.
	answerTimeout = 5 * time.Minute
	// maxTextBytes bounds a question and a quote.
	maxTextBytes = 64 << 10
)

// Answered is an earlier question of the same item and its answer.
type Answered struct{ Question, Answer string }

// Chats is how an open chat answers. Both calls fail for a chat that is not
// open or whose agent cannot answer.
type Chats interface {
	// SideQuestionWorkspace returns the workspace of the chat.
	SideQuestionWorkspace(sessionID string) (string, error)
	// AnswerSideQuestion answers from the conversation as it is now and adds
	// nothing to it. Ending ctx stops it. An agent that can tell calls onText
	// with the whole text so far, which may also start over.
	AnswerSideQuestion(
		ctx context.Context, sessionID, question string, earlier []Answered, onText func(text string),
	) (string, error)
}

// Store persists side questions.
type Store interface {
	// List returns a chat's items, newest first.
	List(ctx context.Context, sessionID string) ([]Item, error)
	Get(ctx context.Context, id string) (Item, error)
	Create(ctx context.Context, item Item, workspaceID string) error
	AddExchange(ctx context.Context, id string, exchange Exchange) error
	// SaveExchange reports false when the exchange is gone.
	SaveExchange(ctx context.Context, exchange Exchange) (bool, error)
	Delete(ctx context.Context, id string) error
	DeleteWorkspace(ctx context.Context, workspaceID string) error
	// FailRunning marks every running exchange as interrupted.
	FailRunning(ctx context.Context, finishedAt int64) error
}

// Publisher sends frontend events.
type Publisher interface {
	Publish(event eventbus.Event)
}

// Deps configures the Service.
type Deps struct {
	Store  Store
	Events Publisher
	// Chats answers; nil while the agents are unavailable.
	Chats Chats
}

// Service implements the sideQuestion RPC namespace.
type Service struct {
	deps Deps

	mu sync.Mutex
	// running are the items waiting for an answer, by id.
	running map[string]*runningAsk
	stopped bool
	asks    sync.WaitGroup
}

// NewService builds the service.
func NewService(deps Deps) *Service {
	return &Service{deps: deps, running: map[string]*runningAsk{}}
}

// Start settles the questions a previous daemon left running.
func (s *Service) Start(ctx context.Context) error {
	return s.deps.Store.FailRunning(ctx, time.Now().UnixMilli())
}

// List returns the chat's side questions, newest first. A running question
// has the text so far as its answer.
func (s *Service) List(ctx context.Context, req ListParams) (ListResult, error) {
	if req.SessionID == "" {
		return ListResult{}, invalidParams("sessionId is required")
	}
	items, err := s.deps.Store.List(ctx, req.SessionID)
	s.fillProgress(items)
	return ListResult{SideQuestions: items}, err
}

// Ask starts a question or a follow-up and returns its item at once; a
// sideQuestion.changed event tells when the answer arrived.
func (s *Service) Ask(ctx context.Context, req AskParams) (Item, error) {
	req.Question = strings.TrimSpace(req.Question)
	if err := validateAsk(req); err != nil {
		return Item{}, err
	}
	workspaceID, err := s.workspaceOf(req.SessionID)
	if err != nil {
		return Item{}, err
	}
	exchange := Exchange{
		ID: uuid.NewString(), Question: req.Question, State: StateRunning, AskedAt: time.Now().UnixMilli(),
	}
	if req.SideQuestionID != "" {
		return s.followUp(ctx, req, exchange)
	}
	item := Item{ID: uuid.NewString(), SessionID: req.SessionID, Quote: req.Quote, CreatedAt: exchange.AskedAt}
	return s.run(item, exchange, func() error {
		created := item
		created.Exchanges = []Exchange{exchange}
		return s.deps.Store.Create(ctx, created, workspaceID)
	})
}

func (s *Service) followUp(ctx context.Context, req AskParams, exchange Exchange) (Item, error) {
	item, err := s.deps.Store.Get(ctx, req.SideQuestionID)
	if err != nil {
		return Item{}, err
	}
	if item.SessionID != req.SessionID {
		return Item{}, invalidParams("the side question belongs to another chat")
	}
	return s.run(item, exchange, func() error { return s.deps.Store.AddExchange(ctx, item.ID, exchange) })
}

// Retry asks the last question of an item again when it has no answer.
func (s *Service) Retry(ctx context.Context, req RefParams) (Item, error) {
	item, err := s.deps.Store.Get(ctx, req.SideQuestionID)
	if err != nil {
		return Item{}, err
	}
	if _, err := s.workspaceOf(item.SessionID); err != nil {
		return Item{}, err
	}
	last := len(item.Exchanges) - 1
	if last < 0 || (item.Exchanges[last].State != StateFailed && item.Exchanges[last].State != StateCancelled) {
		return Item{}, invalidParams("the side question has nothing to ask again")
	}
	exchange := Exchange{
		ID: item.Exchanges[last].ID, Question: item.Exchanges[last].Question,
		State: StateRunning, AskedAt: time.Now().UnixMilli(),
	}
	item.Exchanges = item.Exchanges[:last]
	return s.run(item, exchange, func() error {
		found, err := s.deps.Store.SaveExchange(ctx, exchange)
		if err == nil && !found {
			return ErrNotFound
		}
		return err
	})
}

// Cancel stops the running question of an item; one that is not running is
// left as it is.
func (s *Service) Cancel(_ context.Context, req RefParams) (ActionResult, error) {
	s.stopAsk(req.SideQuestionID)
	return ActionResult{}, nil
}

// Delete removes an item, and stops its running question.
func (s *Service) Delete(ctx context.Context, req RefParams) (ActionResult, error) {
	item, err := s.deps.Store.Get(ctx, req.SideQuestionID)
	if err != nil {
		return ActionResult{}, err
	}
	if err := s.deps.Store.Delete(ctx, item.ID); err != nil {
		return ActionResult{}, err
	}
	s.stopAsk(item.ID)
	s.publish(item)
	return ActionResult{}, nil
}

// DeleteWorkspace removes the items of a closed workspace's chats, which are
// gone with its worktree.
func (s *Service) DeleteWorkspace(ctx context.Context, workspaceID string) error {
	return s.deps.Store.DeleteWorkspace(ctx, workspaceID)
}

func (s *Service) workspaceOf(sessionID string) (string, error) {
	if s.deps.Chats == nil {
		return "", apperror.New(apperror.ToolUnavailable, "agent chats are not available in this daemon")
	}
	return s.deps.Chats.SideQuestionWorkspace(sessionID)
}

func (s *Service) publish(item Item) {
	s.deps.Events.Publish(eventbus.Event{
		Topic: eventbus.TopicSideQuestionChanged, Payload: Changed{SessionID: item.SessionID, SideQuestionID: item.ID},
	})
}

func validateAsk(req AskParams) error {
	switch {
	case req.SessionID == "":
		return invalidParams("sessionId is required")
	case req.SideQuestionID != "" && req.Quote != nil:
		return invalidParams("a follow-up keeps its side question's quote")
	case req.Quote != nil && strings.TrimSpace(req.Quote.Text) == "":
		return invalidParams("the quote is empty")
	case req.Question == "" && req.Quote == nil:
		return invalidParams("question is required without a quote")
	case len(req.Question) > maxTextBytes, req.Quote != nil && len(req.Quote.Text) > maxTextBytes:
		return invalidParams(fmt.Sprintf("a question and a quote take at most %d bytes each", maxTextBytes))
	case req.Quote != nil && req.Quote.File != nil:
		return validateQuoteFile(*req.Quote.File)
	}
	return nil
}

func validateQuoteFile(file QuoteFile) error {
	switch {
	case strings.TrimSpace(file.Path) == "":
		return invalidParams("the quoted file has no path")
	case len(file.Path) > maxTextBytes:
		return invalidParams(fmt.Sprintf("the quoted file's path takes at most %d bytes", maxTextBytes))
	case file.Side != SideOld && file.Side != SideNew:
		return invalidParams(`the quoted lines' side is "old" or "new"`)
	case file.StartLine < 1 || file.EndLine < file.StartLine:
		return invalidParams("the quoted lines run from line 1 or later, the first before the last")
	}
	return nil
}

func invalidParams(message string) error { return apperror.New(apperror.InvalidParams, message) }
