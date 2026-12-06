package browser

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"

	"yishan/apps/cli/internal/apperror"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/rpc"
)

// defaultTimeout bounds one request: opening a page waits for it to load and
// a screenshot may wait for a paint.
const defaultTimeout = 45 * time.Second

// Host is the desktop connection that runs browser requests (an *rpc.Connection).
type Host interface {
	Notify(method string, params any) error
	AddCloseHook(hook func())
}

type reply struct {
	result json.RawMessage
	err    error
}

// pending is a request sent to a host and waiting for its answer.
type pending struct {
	host  Host
	reply chan reply // buffered: an answer never blocks
}

// Service sends browser requests to the attached host and matches its answers.
type Service struct {
	timeout time.Duration

	mu      sync.Mutex
	host    Host
	pending map[string]pending
}

// NewService returns a service with no host attached.
func NewService() *Service {
	return &Service{timeout: defaultTimeout, pending: map[string]pending{}}
}

// Call asks the host to run call and returns its result. It fails at once when
// no host is attached, and when ctx ends, the host disconnects or the request
// times out.
func (s *Service) Call(ctx context.Context, call Call) (json.RawMessage, error) {
	args, err := json.Marshal(call.Args)
	if err != nil {
		return nil, fmt.Errorf("encode browser %s arguments: %w", call.Op, err)
	}
	request := Request{
		RequestID: uuid.NewString(), WorkspaceID: call.WorkspaceID, TabID: call.TabID, Op: call.Op, Args: args,
	}
	wait, err := s.send(request)
	if err != nil {
		return nil, err
	}
	timer := time.NewTimer(s.timeout)
	defer timer.Stop()
	select {
	case answer := <-wait:
		return answer.result, answer.err
	case <-timer.C:
		s.drop(request.RequestID)
		return nil, fmt.Errorf("browser %s: %w", call.Op, ErrTimeout)
	case <-ctx.Done():
		s.drop(request.RequestID)
		return nil, ctx.Err()
	}
}

// send records the request as pending and delivers it to the host.
func (s *Service) send(request Request) (<-chan reply, error) {
	s.mu.Lock()
	host := s.host
	if host == nil {
		s.mu.Unlock()
		return nil, ErrNoHost
	}
	entry := pending{host: host, reply: make(chan reply, 1)}
	s.pending[request.RequestID] = entry
	s.mu.Unlock()
	params := map[string]any{"topic": eventbus.TopicBrowserAgentRequest, "payload": request}
	if err := host.Notify(rpc.MethodFrontendEventsStream, params); err != nil {
		s.drop(request.RequestID)
		return nil, fmt.Errorf("%w: %w", ErrHostGone, err)
	}
	return entry.reply, nil
}

func (s *Service) drop(requestID string) {
	s.mu.Lock()
	delete(s.pending, requestID)
	s.mu.Unlock()
}

// attachHost makes host the browser host; the previous host keeps answering
// the requests it already has.
func (s *Service) attachHost(host Host) {
	s.mu.Lock()
	previous := s.host
	s.host = host
	s.mu.Unlock()
	if previous != host {
		host.AddCloseHook(func() { s.detachHost(host) })
	}
}

// detachHost forgets a closed host and fails the requests it had not answered.
func (s *Service) detachHost(host Host) {
	s.mu.Lock()
	if s.host == host {
		s.host = nil
	}
	var orphaned []pending
	for id, entry := range s.pending {
		if entry.host == host {
			orphaned = append(orphaned, entry)
			delete(s.pending, id)
		}
	}
	s.mu.Unlock()
	for _, entry := range orphaned {
		entry.reply <- reply{err: ErrHostGone}
	}
}

// respond delivers the host's answer to the request it was sent.
func (s *Service) respond(host Host, params RespondParams) error {
	if params.RequestID == "" {
		return apperror.New(apperror.InvalidParams, "requestId is required")
	}
	s.mu.Lock()
	entry, ok := s.pending[params.RequestID]
	ok = ok && entry.host == host
	if ok {
		delete(s.pending, params.RequestID)
	}
	s.mu.Unlock()
	if !ok {
		return errNotPending
	}
	if params.Error != "" {
		entry.reply <- reply{err: apperror.New(apperror.Internal, params.Error)}
		return nil
	}
	result := params.Result
	if len(result) == 0 {
		result = json.RawMessage("null")
	}
	entry.reply <- reply{result: result}
	return nil
}
