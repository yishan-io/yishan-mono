package points

import (
	"context"
	"sync"
	"time"

	"yishan/apps/cli/internal/eventbus"
	"yishan/apps/cli/internal/preferences"
)

// DefaultIdle is how long a chat stays quiet before its list is updated.
const DefaultIdle = 5 * time.Minute

// Store persists the lists.
type Store interface {
	// List returns a chat's points, oldest first.
	List(ctx context.Context, sessionID string) ([]Point, error)
	Get(ctx context.Context, id string) (Point, error)
	SetDismissed(ctx context.Context, id string, at int64) error
	// Apply saves an update and the chat's new mark together.
	Apply(ctx context.Context, chat Chat, change Change) error
	// Chat returns how a chat is read; false for a chat never seen.
	Chat(ctx context.Context, sessionID string) (Chat, bool, error)
	SaveChat(ctx context.Context, chat Chat) error
	DeleteWorkspace(ctx context.Context, workspaceID string) error
}

// Completer sends one prompt to a model: model is "provider/id", empty for
// the default.
type Completer interface {
	Complete(ctx context.Context, model, system, prompt string) (string, error)
}

// Facts reads the state of the task or pull request a point names; nil when
// the ref names neither or it is not found.
type Facts interface {
	Lookup(ctx context.Context, workspaceID, ref string) *Fact
}

// Publisher sends frontend events.
type Publisher interface {
	Publish(event eventbus.Event)
}

// Deps configures the Service.
type Deps struct {
	Store       Store
	Events      Publisher
	Transcripts Transcripts
	// Completer is nil while the Yishan agent is unavailable: lists are kept
	// but not updated.
	Completer   Completer
	Facts       Facts
	Preferences preferences.Store
	// Busy reports a chat whose agent is running; its update waits. Optional.
	Busy func(sessionID string) bool
	// Idle overrides DefaultIdle.
	Idle time.Duration
	// Now overrides time.Now.
	Now func() time.Time
}

// Service implements the points RPC namespace and updates lists in the
// background, one chat at a time.
type Service struct {
	deps Deps

	mu       sync.Mutex
	timers   map[string]*time.Timer
	pending  map[string]bool
	updating string
	stopped  bool
	queue    chan string
	cancel   context.CancelFunc
	done     chan struct{}
}

// NewService builds the service; Start runs its worker.
func NewService(deps Deps) *Service {
	if deps.Idle == 0 {
		deps.Idle = DefaultIdle
	}
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Service{deps: deps, timers: map[string]*time.Timer{}, pending: map[string]bool{},
		queue: make(chan string, 64), done: make(chan struct{})}
}

// Start runs the worker until Shutdown.
func (s *Service) Start() {
	ctx, cancel := context.WithCancel(context.Background())
	s.mu.Lock()
	s.cancel = cancel
	s.mu.Unlock()
	go s.work(ctx)
}

// Shutdown stops the timers and the worker and waits for it.
func (s *Service) Shutdown() {
	s.mu.Lock()
	if s.stopped || s.cancel == nil {
		s.stopped = true
		s.mu.Unlock()
		return
	}
	s.stopped = true
	for id, timer := range s.timers {
		timer.Stop()
		delete(s.timers, id)
	}
	cancel := s.cancel
	s.mu.Unlock()
	cancel()
	<-s.done
}

// List returns a chat's points with the facts of the tasks and pull requests
// they name; a point naming a finished one is settled.
func (s *Service) List(ctx context.Context, req ListParams) (ListResult, error) {
	if req.SessionID == "" {
		return ListResult{}, invalidParams("sessionId is required")
	}
	list, err := s.deps.Store.List(ctx, req.SessionID)
	if err != nil {
		return ListResult{}, err
	}
	chat, _, err := s.deps.Store.Chat(ctx, req.SessionID)
	if err != nil {
		return ListResult{}, err
	}
	s.fillFacts(ctx, chat.WorkspaceID, list)
	s.mu.Lock()
	updating := s.updating == req.SessionID
	s.mu.Unlock()
	return ListResult{Points: list, Updating: updating, ReadAt: chat.ReadAt}, nil
}

func (s *Service) fillFacts(ctx context.Context, workspaceID string, list []Point) {
	if s.deps.Facts == nil {
		return
	}
	for i := range list {
		if list[i].Ref == "" {
			continue
		}
		if fact := s.deps.Facts.Lookup(ctx, workspaceID, list[i].Ref); fact != nil {
			list[i].Fact = fact
			if fact.Finished {
				list[i].State = StateSettled
			}
		}
	}
}

// Dismiss hides a point. It changes nothing else: not the task, not the chat,
// and the agent is not told.
func (s *Service) Dismiss(ctx context.Context, req RefParams) (ActionResult, error) {
	return s.setDismissed(ctx, req.PointID, s.deps.Now().UnixMilli())
}

// Restore shows a dismissed point again.
func (s *Service) Restore(ctx context.Context, req RefParams) (ActionResult, error) {
	return s.setDismissed(ctx, req.PointID, 0)
}

func (s *Service) setDismissed(ctx context.Context, id string, at int64) (ActionResult, error) {
	if id == "" {
		return ActionResult{}, invalidParams("pointId is required")
	}
	point, err := s.deps.Store.Get(ctx, id)
	if err != nil {
		return ActionResult{}, err
	}
	if err := s.deps.Store.SetDismissed(ctx, id, at); err != nil {
		return ActionResult{}, err
	}
	s.publish(point.SessionID)
	return ActionResult{}, nil
}

// DeleteWorkspace removes the lists of a closed workspace's chats, which are
// gone with its worktree.
func (s *Service) DeleteWorkspace(ctx context.Context, workspaceID string) error {
	return s.deps.Store.DeleteWorkspace(ctx, workspaceID)
}

func (s *Service) publish(sessionID string) {
	if s.deps.Events == nil {
		return
	}
	s.deps.Events.Publish(eventbus.Event{Topic: eventbus.TopicPointsChanged, Payload: Changed{SessionID: sessionID}})
}
