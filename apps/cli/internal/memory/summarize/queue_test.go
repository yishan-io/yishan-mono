package summarize

import (
	"sync"
	"testing"
	"time"
)

// TestSummarizeQueueSerializesRuns covers the queue's core contract: at most
// one run is in flight per queue even with concurrent submits.
func TestSummarizeQueueSerializesRuns(t *testing.T) {
	q := &Queue{}
	var mu sync.Mutex
	inFlight := 0
	maxInFlight := 0

	run := func(req Request) {
		mu.Lock()
		inFlight++
		if inFlight > maxInFlight {
			maxInFlight = inFlight
		}
		mu.Unlock()

		time.Sleep(5 * time.Millisecond)

		mu.Lock()
		inFlight--
		mu.Unlock()
	}

	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			q.Submit(Request{Agent: "pi", WorktreePath: "/ws"}, run)
		}(i)
	}
	wg.Wait()

	// Wait until the queue drains (all coalesced runs finished) before
	// asserting on the observed concurrency.
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		q.mu.Lock()
		idle := !q.inFlight
		q.mu.Unlock()
		if idle {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}

	if maxInFlight != 1 {
		t.Fatalf("expected at most 1 concurrent run, saw %d", maxInFlight)
	}
}

// TestSummarizeQueueCoalescesPending covers the pending-overwrite rule: while
// a run is in flight, newer requests replace the pending one instead of
// stacking.
func TestSummarizeQueueCoalescesPending(t *testing.T) {
	q := &Queue{}

	var mu sync.Mutex
	ran := make([]string, 0)
	block := make(chan struct{})
	started := make(chan struct{})

	run := func(req Request) {
		mu.Lock()
		ran = append(ran, req.WorktreePath)
		mu.Unlock()
		if req.WorktreePath == "first" {
			close(started)
			<-block
		}
	}

	q.Submit(Request{WorktreePath: "first"}, run)

	// Wait for the first run to start, then Submit two successors while it is
	// blocked: only the newest should run afterward.
	<-started
	q.Submit(Request{WorktreePath: "second"}, run)
	q.Submit(Request{WorktreePath: "third"}, run)

	close(block)
	// Wait until the drain loop has finished: the queue is idle again.
	deadline := time.Now().Add(5 * time.Second)
	for {
		q.mu.Lock()
		idle := !q.inFlight
		q.mu.Unlock()
		if idle {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("timed out waiting for the queue to drain")
		}
		time.Sleep(5 * time.Millisecond)
	}

	mu.Lock()
	defer mu.Unlock()
	if len(ran) != 2 || ran[0] != "first" || ran[1] != "third" {
		t.Fatalf("expected first then newest pending to run, got %v", ran)
	}
}

// TestSummarizeQueueDrainsAfterIdle covers the shutdown exit path: once no
// request is pending and the in-flight run finishes, the queue returns to
// idle (inFlight false) and holds no goroutine.
func TestSummarizeQueueDrainsAfterIdle(t *testing.T) {
	q := &Queue{}
	ran := make(chan struct{}, 1)

	run := func(req Request) {
		ran <- struct{}{}
	}

	q.Submit(Request{WorktreePath: "one"}, run)
	<-ran

	// Poll until the queue drains (the run goroutine releases inFlight).
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		q.mu.Lock()
		idle := !q.inFlight
		q.mu.Unlock()
		if idle {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("queue did not drain back to idle after the run completed")
}

// TestSummarizeQueueAcceptsNewWorkAfterDrain covers restart after shutdown:
// a fresh Submit after the queue drained starts a new run normally.
func TestSummarizeQueueAcceptsNewWorkAfterDrain(t *testing.T) {
	q := &Queue{}
	ran := make(chan struct{}, 2)

	run := func(req Request) {
		ran <- struct{}{}
	}

	q.Submit(Request{WorktreePath: "one"}, run)
	<-ran
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		q.mu.Lock()
		idle := !q.inFlight
		q.mu.Unlock()
		if idle {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}

	q.Submit(Request{WorktreePath: "two"}, run)
	select {
	case <-ran:
		// ok
	case <-time.After(2 * time.Second):
		t.Fatal("queue did not run the request submitted after drain")
	}
}
