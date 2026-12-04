package lsp

import (
	"context"
	"errors"
	"sync"
	"time"
)

// defaultSettle is the quiet period after the latest publication before a
// push-diagnostics result counts as settled.
const defaultSettle = 800 * time.Millisecond

type publication struct {
	version     int
	diagnostics []diagnostic
}

// waitOptions describes one wait for diagnostics.
type waitOptions struct {
	// settle is the quiet period after a publication before settling.
	settle time.Duration
	// afterVersion: only publications newer than this count.
	afterVersion int
	// grace, when set, ends the wait with the fallback (or the newest
	// publication) if nothing newer arrives in time.
	grace time.Duration
	// fallback is the result when the grace period passes without news; a
	// non-nil fallback also stops a provisional empty publication from settling.
	fallback    []diagnostic
	hasFallback bool
	// overall is the hard ceiling for the whole wait.
	overall    time.Duration
	serverName string
}

type waiter struct {
	queue  []publication
	signal chan struct{}
	err    error
}

// tracker records push publications per document and lets callers wait for a
// settled result.
type tracker struct {
	mu       sync.Mutex
	pubs     map[string]publication
	waiters  map[string]map[*waiter]struct{}
	rejected error
}

func newTracker() *tracker {
	return &tracker{pubs: map[string]publication{}, waiters: map[string]map[*waiter]struct{}{}}
}

// register records a publication and wakes the waiters for its document.
func (t *tracker) register(uri string, diagnostics []diagnostic) {
	t.mu.Lock()
	defer t.mu.Unlock()
	pub := publication{version: t.pubs[uri].version + 1, diagnostics: diagnostics}
	t.pubs[uri] = pub
	for w := range t.waiters[uri] {
		w.queue = append(w.queue, pub)
		select {
		case w.signal <- struct{}{}:
		default:
		}
	}
}

func (t *tracker) versionOf(uri string) int {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.pubs[uri].version
}

func (t *tracker) hasDiagnostics(uri string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return len(t.pubs[uri].diagnostics) > 0
}

func (t *tracker) latest(uri string) (publication, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	pub, ok := t.pubs[uri]
	return pub, ok
}

// rejectAll fails every waiting wait and every later one.
func (t *tracker) rejectAll(message string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.rejected = errors.New(message)
	for _, set := range t.waiters {
		for w := range set {
			w.err = t.rejected
			select {
			case w.signal <- struct{}{}:
			default:
			}
		}
	}
}

// subscribe adds a waiter that starts with the document's current publication.
func (t *tracker) subscribe(uri string) *waiter {
	w := &waiter{signal: make(chan struct{}, 1)}
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.waiters[uri] == nil {
		t.waiters[uri] = map[*waiter]struct{}{}
	}
	t.waiters[uri][w] = struct{}{}
	if pub, ok := t.pubs[uri]; ok {
		w.queue = append(w.queue, pub)
		w.signal <- struct{}{}
	}
	return w
}

func (t *tracker) unsubscribe(uri string, w *waiter) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.waiters[uri], w)
	if len(t.waiters[uri]) == 0 {
		delete(t.waiters, uri)
	}
}

func (w *waiter) drain(t *tracker) ([]publication, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	queue := w.queue
	w.queue = nil
	return queue, w.err
}

// settleTimer is the restartable quiet-period timer of one wait.
type settleTimer struct {
	timer *time.Timer
	c     <-chan time.Time
}

func (s *settleTimer) restart(d time.Duration) {
	s.stop()
	s.timer = time.NewTimer(d)
	s.c = s.timer.C
}

func (s *settleTimer) stop() {
	if s.timer != nil {
		s.timer.Stop()
	}
}

// wait returns a settled diagnostics result for the document. It settles when
// no publication newer than afterVersion arrives for the settle period, ends
// early on the grace period, and gives up at the overall ceiling.
func (t *tracker) wait(ctx context.Context, uri string, opts waitOptions) ([]diagnostic, error) {
	w := t.subscribe(uri)
	defer t.unsubscribe(uri, w)
	overall := time.NewTimer(opts.overall)
	defer overall.Stop()
	var graceC <-chan time.Time
	if opts.grace > 0 {
		grace := time.NewTimer(min(opts.grace, opts.overall))
		defer grace.Stop()
		graceC = grace.C
	}
	settle := &settleTimer{}
	defer settle.stop()
	sawNonEmpty := false
	for {
		select {
		case <-w.signal:
			pubs, err := w.drain(t)
			if err != nil {
				return nil, err
			}
			for _, pub := range pubs {
				if countsAsPublication(pub, opts, sawNonEmpty) {
					sawNonEmpty = sawNonEmpty || len(pub.diagnostics) > 0
					graceC = nil
					settle.restart(opts.settle)
				}
			}
		case <-settle.c:
			pub, _ := t.latest(uri)
			return pub.diagnostics, nil
		case <-graceC:
			return t.endOfGrace(uri, opts), nil
		case <-overall.C:
			return t.overallTimeout(uri, opts)
		case <-ctx.Done():
			return nil, modelError("%s LSP request aborted.", opts.serverName)
		}
	}
}

// countsAsPublication reports whether a publication restarts the settle
// timer: it must be newer than the wait's version, and a provisional empty one
// must not settle a wait whose fallback (silent push or empty pull) is pending.
func countsAsPublication(pub publication, opts waitOptions, sawNonEmpty bool) bool {
	if pub.version <= opts.afterVersion {
		return false
	}
	return !(opts.hasFallback && len(pub.diagnostics) == 0 && !sawNonEmpty)
}

func (t *tracker) endOfGrace(uri string, opts waitOptions) []diagnostic {
	if pub, ok := t.latest(uri); ok && pub.version > opts.afterVersion {
		return pub.diagnostics
	}
	return opts.fallback
}

func (t *tracker) overallTimeout(uri string, opts waitOptions) ([]diagnostic, error) {
	if pub, ok := t.latest(uri); ok && pub.version > opts.afterVersion {
		return pub.diagnostics, nil
	}
	if opts.hasFallback {
		return opts.fallback, nil
	}
	return nil, modelError("%s LSP did not return diagnostics for %s before timeout.", opts.serverName, uri)
}
