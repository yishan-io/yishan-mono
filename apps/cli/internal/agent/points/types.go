// Package points keeps a short list of the points of an agent chat and where
// each one stands, so the user can pick a chat up again after a break. Once a
// chat has been quiet for a while, a model reads the messages added since the
// last time with the list as it is and answers with operations on the list
// (create, update), which this package checks against the transcript before
// it applies them. The state of a task or pull request a point names comes
// from local data, not from the model.
//
// The list is never sent to the agent and never written into the chat. It
// knows no agent: transcripts come through the Transcripts port.
package points

import (
	"yishan/apps/cli/internal/apperror"
)

// The points.* methods.
const (
	MethodList         = "points.list"
	MethodRefresh      = "points.refresh"
	MethodDismiss      = "points.dismiss"
	MethodRestore      = "points.restore"
	MethodGetConfig    = "points.getConfig"
	MethodUpdateConfig = "points.updateConfig"
)

// ErrNotFound reports an unknown point.
var ErrNotFound = apperror.NewSentinel(apperror.NotFound, "point not found")

// Agent is the kind of chat a list belongs to.
type Agent string

const (
	// AgentYs is a Yishan agent session; its transcript is the agent's.
	AgentYs Agent = "ys"
	// AgentClaude is a Claude Code chat; its transcript is a file.
	AgentClaude Agent = "claude"
)

// State is where a point stands.
type State string

const (
	// StateWaiting: the agent asked or proposed something the user has not answered.
	StateWaiting State = "waiting"
	// StateOpen: being discussed, in progress, or unclear.
	StateOpen State = "open"
	// StateNotDiscussed: raised but never discussed.
	StateNotDiscussed State = "not_discussed"
	// StateParked: the user said to leave it for later.
	StateParked State = "parked"
	// StateSettled: decided, or done and accepted.
	StateSettled State = "settled"
)

// valid reports a state the list knows.
func (s State) valid() bool {
	switch s {
	case StateWaiting, StateOpen, StateNotDiscussed, StateParked, StateSettled:
		return true
	}
	return false
}

// FactKind is what a point's ref names.
type FactKind string

const (
	FactTask        FactKind = "task"
	FactPullRequest FactKind = "pullRequest"
)

// Fact is the state of the task or pull request a point names, read from
// local data when the list is read.
type Fact struct {
	Kind FactKind `json:"kind"`
	// Label is the task key or "#<number>".
	Label string `json:"label"`
	// Status is the task's status or the pull request's state.
	Status string `json:"status"`
	// Finished is a done task or a merged pull request: the point is settled.
	Finished bool `json:"finished"`
}

// Point is one point of a chat.
type Point struct {
	ID        string `json:"id"`
	SessionID string `json:"sessionId"`
	Title     string `json:"title"`
	// State is where it stands; a finished Fact makes it settled.
	State   State  `json:"state"`
	Summary string `json:"summary"`
	// Ref is the task key, task id or pull request number the model named.
	Ref  string `json:"ref,omitempty"`
	Fact *Fact  `json:"fact,omitempty"`
	// MessageID is the transcript entry the quote is in.
	MessageID string `json:"messageId"`
	Quote     string `json:"quote"`
	// DismissedAt is Unix milliseconds, 0 while the point is shown.
	DismissedAt int64 `json:"dismissedAt"`
	CreatedAt   int64 `json:"createdAt"`
	UpdatedAt   int64 `json:"updatedAt"`
}

// Chat is how a chat's transcript is read and how far it was read.
type Chat struct {
	SessionID      string
	WorkspaceID    string
	Agent          Agent
	TranscriptPath string
	// Mark is the id of the last transcript entry read.
	Mark string
	// ReadAt is Unix milliseconds, 0 before the first read.
	ReadAt int64
}

// ListParams names the chat.
type ListParams struct {
	SessionID string `json:"sessionId"`
}

// ListResult holds a chat's points, oldest first.
type ListResult struct {
	Points []Point `json:"points"`
	// Updating is true while the list is being brought up to date.
	Updating bool `json:"updating"`
	// ReadAt is when the chat was last read, Unix milliseconds; 0 if never.
	ReadAt int64 `json:"readAt"`
}

// RefreshParams ask to bring a chat's list up to date now. A chat the daemon
// has not seen is read once its agent and workspace are given.
type RefreshParams struct {
	SessionID   string `json:"sessionId"`
	WorkspaceID string `json:"workspaceId,omitempty"`
	Agent       Agent  `json:"agent,omitempty"`
}

// RefParams name one point.
type RefParams struct {
	PointID string `json:"pointId"`
}

// ActionResult acknowledges a refresh, dismiss or restore.
type ActionResult struct{}

// Changed is the points.changed event: a chat's list changed, or started or
// stopped updating.
type Changed struct {
	SessionID string `json:"sessionId"`
}

func invalidParams(message string) error { return apperror.New(apperror.InvalidParams, message) }
