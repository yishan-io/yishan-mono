package schedule

import (
	"context"
	"errors"
	"sync"
	"time"
)

const (
	// dueCutoff is how late an occurrence may fire on time; later ones are
	// left to the catch-up rule.
	dueCutoff = time.Minute
	// reconcileInterval is the safety re-read of the stored schedule.
	reconcileInterval = time.Hour
)

var errClockCallbacks = errors.New("clock requires snapshot and claim callbacks")

// Occurrence is the next due time of one active rule.
type Occurrence struct {
	RuleID string
	Due    time.Time
}

// SnapshotFunc reconciles the stored schedule, leaving the protected
// occurrences alone, and returns every active rule's next occurrence.
type SnapshotFunc func(context.Context, []Occurrence) ([]Occurrence, error)

// ClaimFunc fires the occurrence of a rule due at the given time and returns
// the rule's next occurrence.
type ClaimFunc func(context.Context, string, time.Time) (time.Time, error)

// Clock fires each active rule at its next occurrence for one daemon
// lifetime.
//
// One loop goroutine owns the armed occurrences. It sleeps until the earliest
// one, claims it and re-arms the rule for the claim's next occurrence.
// Snapshots and claims run on the loop, so they never overlap. The work a
// claim starts runs in the hub, not here.
type Clock struct {
	ctx      context.Context
	cancel   context.CancelFunc
	snapshot SnapshotFunc
	claim    ClaimFunc
	now      func() time.Time
	wake     chan struct{}
	wg       sync.WaitGroup

	startMu sync.Mutex
	started bool

	armed map[string]time.Time // owned by the loop goroutine (and Start before it launches)
}

// NewClock constructs a clock without starting it.
func NewClock(snapshot SnapshotFunc, claim ClaimFunc) (*Clock, error) {
	if snapshot == nil || claim == nil {
		return nil, errClockCallbacks
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Clock{
		ctx: ctx, cancel: cancel, snapshot: snapshot, claim: claim, now: time.Now,
		wake: make(chan struct{}, 1), armed: make(map[string]time.Time),
	}, nil
}

// Start reads the stored schedule and starts the loop.
func (c *Clock) Start() error {
	c.startMu.Lock()
	defer c.startMu.Unlock()
	if c.started || c.ctx.Err() != nil {
		return nil
	}
	if err := c.reconcile(); err != nil {
		c.cancel()
		return err
	}
	c.started = true
	c.wg.Add(1)
	go c.loop()
	return nil
}

// Refresh asks the loop to re-read the stored schedule. It never blocks, and
// pending requests coalesce. Reconciliation is best-effort; the periodic
// reconcile retries it.
func (c *Clock) Refresh() {
	select {
	case c.wake <- struct{}{}:
	default:
	}
}

// Close stops the loop, cancels the context passed to callbacks, and waits
// for the loop to return. It is idempotent.
func (c *Clock) Close() {
	c.cancel()
	c.startMu.Lock() // Wait for a concurrent Start so its goroutine is counted.
	defer c.startMu.Unlock()
	c.wg.Wait()
}

func (c *Clock) loop() {
	defer c.wg.Done()
	ticker := time.NewTicker(reconcileInterval)
	defer ticker.Stop()
	for {
		c.dispatchDue()
		timer := time.NewTimer(c.untilNextDue())
		select {
		case <-c.ctx.Done():
			timer.Stop()
			return
		case <-c.wake:
			_ = c.reconcile()
		case <-ticker.C:
			_ = c.reconcile()
		case <-timer.C:
		}
		timer.Stop()
	}
}

func (c *Clock) untilNextDue() time.Duration {
	delay := reconcileInterval
	for _, due := range c.armed {
		delay = min(delay, due.Sub(c.now()))
	}
	return max(delay, 0)
}

// reconcile replaces the armed occurrences with the future ones in the
// stored schedule. Armed occurrences are protected from the fast-forward.
func (c *Clock) reconcile() error {
	protected := make([]Occurrence, 0, len(c.armed))
	for ruleID, due := range c.armed {
		protected = append(protected, Occurrence{RuleID: ruleID, Due: due})
	}
	occurrences, err := c.snapshot(c.ctx, protected)
	if err != nil || c.ctx.Err() != nil {
		return err
	}
	clear(c.armed)
	for _, occurrence := range occurrences {
		if occurrence.RuleID != "" && occurrence.Due.After(c.now()) {
			c.armed[occurrence.RuleID] = occurrence.Due
		}
	}
	return nil
}

// dispatchDue claims every due occurrence. Occurrences that are too late, or
// whose claim fails, are dropped; reconcile then fast-forwards them.
func (c *Clock) dispatchDue() {
	now := c.now()
	needReconcile := false
	for ruleID, due := range c.armed {
		if due.After(now) || c.ctx.Err() != nil {
			continue
		}
		delete(c.armed, ruleID)
		if now.Sub(due) > dueCutoff {
			needReconcile = true
			continue
		}
		next, err := c.claim(c.ctx, ruleID, due)
		if err != nil {
			needReconcile = true
			continue
		}
		if next.After(c.now()) {
			c.armed[ruleID] = next
		}
	}
	if needReconcile && c.ctx.Err() == nil {
		_ = c.reconcile()
	}
}
