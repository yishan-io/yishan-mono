package workspace

// State is the runtime state of an open workspace instance.
type State string

const (
	// StateActive is the normal running state.
	StateActive State = "active"
	// StateClosing marks a workspace whose close/teardown is in flight.
	// A failed teardown leaves the instance in this state.
	StateClosing State = "closing"
	// StateError marks a workspace whose worktree is unusable (missing path,
	// not a worktree); the UI offers close-only for it.
	StateError State = "error"
)

// Health is the health detail of a workspace instance. The empty value means
// healthy.
type Health string

const (
	// HealthOK means the instance is healthy (no detail).
	HealthOK Health = ""
	// HealthPathMissing means the worktree path does not exist.
	HealthPathMissing Health = "path-missing"
	// HealthNotWorktree means the path exists but is not a git worktree.
	HealthNotWorktree Health = "not-worktree"
)
