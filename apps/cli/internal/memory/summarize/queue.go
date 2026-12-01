package summarize

import "sync"

// Queue is the single owner of per-context-root summarization
// serialization: it ensures at most one summarization is in flight per
// context root while coalescing additional requests into a single pending
// retry. The run loop drains itself when no request is pending, so an idle
// queue holds no goroutine.
type Queue struct {
	mu       sync.Mutex
	inFlight bool
	pending  *Request // at most one pending; newer replaces older
}

// Request is one queued session-summarization request.
type Request struct {
	Agent        string
	WorktreePath string
	ProjectID    string
}

// Submit enqueues a request and runs it (plus any coalesced successor) on a
// single goroutine. While a summarization is in flight, newer requests for
// the same root replace the pending one — the in-flight run re-reads
// MEMORY.md when it finishes, so the latest session data is what matters.
func (q *Queue) Submit(req Request, run func(Request)) {
	q.mu.Lock()
	if q.inFlight {
		// A summarization is already running for this root.
		// Overwrite any pending request with the newer one — the in-flight
		// summarization will re-read MEMORY.md when it finishes, so the
		// latest session data is what matters.
		q.pending = &req
		q.mu.Unlock()
		return
	}
	q.inFlight = true
	q.mu.Unlock()

	go func() {
		for {
			run(req)

			q.mu.Lock()
			next := q.pending
			q.pending = nil
			if next == nil {
				q.inFlight = false
				q.mu.Unlock()
				return
			}
			req = *next
			q.mu.Unlock()
		}
	}()
}
