// Package canceltest checks that a native tool stops when its context ends,
// as every native tool must: a subagent is stopped by cancelling its context,
// and a tool that runs on keeps working after its run ended.
package canceltest

import (
	"context"
	"sync"
	"testing"
	"time"
)

// Bound is how soon a tool must return once its context ends.
const Bound = 2 * time.Second

// beforeCancel is how long Check waits before cancelling a call that does
// not report when it blocks.
const beforeCancel = 100 * time.Millisecond

// Blocker is a fake backend call that blocks until its context ends.
type Blocker struct {
	started chan struct{}
	once    sync.Once
}

// NewBlocker makes a Blocker.
func NewBlocker() *Blocker { return &Blocker{started: make(chan struct{})} }

// Started is closed once a call blocks.
func (b *Blocker) Started() <-chan struct{} { return b.started }

// Block reports that the call blocks, and returns the context's error when
// it ends.
func (b *Blocker) Block(ctx context.Context) error {
	b.once.Do(func() { close(b.started) })
	<-ctx.Done()
	return ctx.Err()
}

// Check runs call, cancels its context once started is closed (or a moment
// after it began, for a nil started), and fails unless call returns within
// Bound of the cancellation. It may return an error or a result saying it was
// cancelled.
func Check(t *testing.T, started <-chan struct{}, call func(ctx context.Context) error) {
	t.Helper()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- call(ctx) }()
	select {
	case <-waitFor(started):
	case err := <-done:
		t.Fatalf("the call returned before it was cancelled: %v", err)
	}
	cancel()
	select {
	case err := <-done:
		t.Logf("the cancelled call returned: %v", err)
	case <-time.After(Bound):
		t.Fatalf("the call ran on for %s after it was cancelled", Bound)
	}
}

func waitFor(started <-chan struct{}) <-chan struct{} {
	if started != nil {
		return started
	}
	elapsed := make(chan struct{})
	time.AfterFunc(beforeCancel, func() { close(elapsed) })
	return elapsed
}
