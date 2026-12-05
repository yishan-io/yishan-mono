package delegation

import (
	"context"
	"errors"
	"path/filepath"
	"slices"
	"sync"

	"yishan/apps/cli/internal/nativeagent/role"
)

// DefaultReadLimit is how many read runs the daemon runs at once.
const DefaultReadLimit = 4

// ErrNotWaiting is returned by Wait for a slot that was released, or yielded
// and not resumed.
var ErrNotWaiting = errors.New("ys delegation: the slot is not waiting")

// Scheduler decides when runs may work. It is one for the whole daemon, so
// runs of different parents see each other. Runs share a directory (normally
// the workspace root): a write run has its directory to itself, read runs share
// it, and read runs across all directories are limited. Requests are served in
// order within a directory; a request that must wait does not hold up other
// directories.
type Scheduler struct {
	readLimit int

	mu      sync.Mutex
	reads   int // granted read slots, all directories
	dirs    map[string]*dirHold
	waiting []*Slot
}

// dirHold is what holds one directory.
type dirHold struct {
	readers int
	writer  bool
}

type slotState int

const (
	slotWaiting slotState = iota
	slotHeld
	slotYielded
	slotReleased
)

// Slot is one run's place in the scheduler.
type Slot struct {
	scheduler *Scheduler
	access    role.Access
	dir       string

	// state and granted are guarded by scheduler.mu; granted is closed when
	// the slot is granted and replaced when it waits again.
	state   slotState
	granted chan struct{}
}

// NewScheduler creates a scheduler; a readLimit below 1 is DefaultReadLimit.
func NewScheduler(readLimit int) *Scheduler {
	if readLimit < 1 {
		readLimit = DefaultReadLimit
	}
	return &Scheduler{readLimit: readLimit, dirs: map[string]*dirHold{}}
}

// Request asks for a slot for a run of access in dir. The slot is granted at
// once when it can be (Granted); otherwise it waits in line (Wait).
func (s *Scheduler) Request(access role.Access, dir string) *Slot {
	slot := &Slot{scheduler: s, access: access, dir: filepath.Clean(dir)}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.enqueueLocked(slot)
	return slot
}

// Granted reports whether the slot is held now.
func (slot *Slot) Granted() bool {
	slot.scheduler.mu.Lock()
	defer slot.scheduler.mu.Unlock()
	return slot.state == slotHeld
}

// Wait blocks until the slot is granted or ctx ends. When ctx ends first the
// slot leaves the line and is released.
func (slot *Slot) Wait(ctx context.Context) error {
	s := slot.scheduler
	s.mu.Lock()
	granted, state := slot.granted, slot.state
	s.mu.Unlock()
	if state == slotReleased || state == slotYielded {
		return ErrNotWaiting
	}
	select {
	case <-granted:
		return nil
	case <-ctx.Done():
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if slot.state == slotHeld {
		return nil // granted while ctx ended
	}
	s.releaseLocked(slot)
	return ctx.Err()
}

// Yield gives up what the slot holds while its run waits for the user. A
// read run gives up its place; a write run keeps its directory, because its
// half-done changes are in it. Resume asks again.
func (slot *Slot) Yield() {
	s := slot.scheduler
	s.mu.Lock()
	defer s.mu.Unlock()
	if slot.state != slotHeld || slot.access == role.AccessWrite {
		return
	}
	s.freeLocked(slot)
	slot.state = slotYielded
	s.drainLocked()
}

// Resume puts a yielded slot back in line; Wait then blocks until it is
// granted again. A slot that did not yield is left as it is.
func (slot *Slot) Resume() {
	s := slot.scheduler
	s.mu.Lock()
	defer s.mu.Unlock()
	if slot.state == slotYielded {
		s.enqueueLocked(slot)
	}
}

// Release frees the slot, or takes it out of line. It is idempotent.
func (slot *Slot) Release() {
	s := slot.scheduler
	s.mu.Lock()
	defer s.mu.Unlock()
	s.releaseLocked(slot)
}

func (s *Scheduler) enqueueLocked(slot *Slot) {
	slot.state = slotWaiting
	slot.granted = make(chan struct{})
	s.waiting = append(s.waiting, slot)
	s.drainLocked()
}

func (s *Scheduler) releaseLocked(slot *Slot) {
	switch slot.state {
	case slotHeld:
		s.freeLocked(slot)
	case slotWaiting:
		s.waiting = slices.DeleteFunc(s.waiting, func(waiting *Slot) bool { return waiting == slot })
	case slotYielded, slotReleased:
	}
	slot.state = slotReleased
	s.drainLocked()
}

func (s *Scheduler) freeLocked(slot *Slot) {
	hold := s.dirs[slot.dir]
	if slot.access == role.AccessWrite {
		hold.writer = false
	} else {
		hold.readers--
		s.reads--
	}
	if hold.readers == 0 && !hold.writer {
		delete(s.dirs, slot.dir)
	}
}

// drainLocked grants every waiting slot that fits, in order. Once a slot in a
// directory waits, later ones in that directory wait too; once a read waits
// for the read limit, later reads wait too.
func (s *Scheduler) drainLocked() {
	blockedDirs := map[string]bool{}
	readsBlocked := false
	remaining := s.waiting[:0]
	for _, slot := range s.waiting {
		hold := s.dirs[slot.dir]
		if hold == nil {
			hold = &dirHold{}
		}
		fits := !blockedDirs[slot.dir] && !hold.writer
		if slot.access == role.AccessWrite {
			fits = fits && hold.readers == 0
		} else {
			readsFree := !readsBlocked && s.reads < s.readLimit
			readsBlocked = readsBlocked || (fits && !readsFree)
			fits = fits && readsFree
		}
		if !fits {
			blockedDirs[slot.dir] = true
			remaining = append(remaining, slot)
			continue
		}
		s.grantLocked(slot, hold)
	}
	clear(s.waiting[len(remaining):])
	s.waiting = remaining
}

func (s *Scheduler) grantLocked(slot *Slot, hold *dirHold) {
	if slot.access == role.AccessWrite {
		hold.writer = true
	} else {
		hold.readers++
		s.reads++
	}
	s.dirs[slot.dir] = hold
	slot.state = slotHeld
	close(slot.granted)
}
