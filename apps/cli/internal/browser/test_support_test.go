package browser

import (
	"encoding/json"
	"errors"
	"sync"
	"testing"
	"time"
)

// fakeHost records the requests it is sent and runs its close hooks on demand.
type fakeHost struct {
	mu        sync.Mutex
	requests  chan Request
	hooks     []func()
	notifyErr error
}

func newFakeHost() *fakeHost { return &fakeHost{requests: make(chan Request, 8)} }

func (h *fakeHost) Notify(method string, params any) error {
	if h.notifyErr != nil {
		return h.notifyErr
	}
	envelope, ok := params.(map[string]any)
	if !ok || method != "events.frontendStream" {
		return errors.New("unexpected notification")
	}
	request, ok := envelope["payload"].(Request)
	if !ok || envelope["topic"] != "browser.agent.request" {
		return errors.New("unexpected payload")
	}
	h.requests <- request
	return nil
}

func (h *fakeHost) AddCloseHook(hook func()) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.hooks = append(h.hooks, hook)
}

func (h *fakeHost) close() {
	h.mu.Lock()
	hooks := h.hooks
	h.mu.Unlock()
	for _, hook := range hooks {
		hook()
	}
}

// next waits for the next request the host is sent.
func (h *fakeHost) next(t *testing.T) Request {
	t.Helper()
	select {
	case request := <-h.requests:
		return request
	case <-time.After(2 * time.Second):
		t.Fatal("the host was sent no request")
		return Request{}
	}
}

type callResult struct {
	result json.RawMessage
	err    error
}
