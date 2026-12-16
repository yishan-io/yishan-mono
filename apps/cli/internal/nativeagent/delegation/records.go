// Package delegation runs the Yishan agent's subagents: child sessions a
// parent session delegates a task to. A run's history lives in the session
// files, not in a database: the parent's transcript holds a "subagent" record
// when a run starts and another when it finishes, and the child's holds a
// "subagent_parent" record naming its parent. What is running now is the
// daemon's own state and ends with it.
package delegation

import (
	"context"
	"encoding/json"
	"fmt"

	"yishan/apps/cli/internal/nativeagent/session"
)

const (
	// RecordType is the custom entry type of a parent's run records.
	RecordType = "subagent"
	// ParentRecordType is the custom entry type of a child's parent link.
	ParentRecordType = "subagent_parent"
)

// Placement says where a child runs and shows.
type Placement string

// PlacementInline runs the child in its parent's directory, shown in the
// parent's tab. Children in a workspace of their own come later.
const PlacementInline Placement = "inline"

// Relation says what the parent is to the child.
type Relation string

// RelationOwned ties the child to its parent: closing the parent cancels it
// and its result goes back to the parent. Supervised children come later.
const RelationOwned Relation = "owned"

// Usage is what a run's model calls used.
type Usage struct {
	Input       int     `json:"input"`
	Output      int     `json:"output"`
	CacheRead   int     `json:"cacheRead"`
	CacheWrite  int     `json:"cacheWrite"`
	TotalTokens int     `json:"totalTokens"`
	CostUSD     float64 `json:"costUsd,omitempty"`
}

// Start is a run as it began.
type Start struct {
	RunID          string
	ChildSessionID string
	Role           string
	Prompt         string
	Background     bool
	// ToolCallID is the parent's Agent tool call; empty for a follow-up task the user gave.
	ToolCallID  string
	CWD         string
	WorkspaceID string
	Placement   Placement
	Relation    Relation
}

// Finish is how a run ended.
type Finish struct {
	RunID   string
	Status  Status
	Cause   Cause
	Summary string
	Usage   *Usage
}

// ParentLink is a child's record of the session it works for.
type ParentLink struct {
	ParentSessionID string    `json:"parentSessionId"`
	ParentCWD       string    `json:"parentCwd"`
	RunID           string    `json:"runId"`
	Role            string    `json:"role"`
	Placement       Placement `json:"placement"`
	Relation        Relation  `json:"relation"`
}

// recordEvent tells a start record from a finish record.
type recordEvent string

const (
	eventStarted  recordEvent = "started"
	eventFinished recordEvent = "finished"
)

// record is a run record as stored.
type record struct {
	Event recordEvent `json:"event"`
	RunID string      `json:"runId"`

	ChildSessionID string    `json:"childSessionId,omitempty"`
	Role           string    `json:"role,omitempty"`
	Prompt         string    `json:"prompt,omitempty"`
	Background     bool      `json:"background,omitempty"`
	ToolCallID     string    `json:"toolCallId,omitempty"`
	CWD            string    `json:"cwd,omitempty"`
	WorkspaceID    string    `json:"workspaceId,omitempty"`
	Placement      Placement `json:"placement,omitempty"`
	Relation       Relation  `json:"relation,omitempty"`

	Status  Status `json:"status,omitempty"`
	Cause   Cause  `json:"cause,omitempty"`
	Summary string `json:"summary,omitempty"`
	Usage   *Usage `json:"usage,omitempty"`
}

// entryLog is the part of a session the records are written to and read from.
type entryLog interface {
	AppendEntry(customType string, data any) error
	Entries(ctx context.Context, customType string) ([]session.Entry, error)
}

var _ entryLog = (*session.Session)(nil)

// RecordStart writes a run's start into its parent's transcript.
func RecordStart(parent entryLog, start Start) error {
	return parent.AppendEntry(RecordType, record{
		Event: eventStarted, RunID: start.RunID, ChildSessionID: start.ChildSessionID, Role: start.Role,
		Prompt: start.Prompt, Background: start.Background, ToolCallID: start.ToolCallID, CWD: start.CWD,
		WorkspaceID: start.WorkspaceID, Placement: start.Placement, Relation: start.Relation,
	})
}

// RecordFinish writes a run's end into its parent's transcript.
func RecordFinish(parent entryLog, finish Finish) error {
	return parent.AppendEntry(RecordType, record{
		Event: eventFinished, RunID: finish.RunID, Status: finish.Status, Cause: finish.Cause,
		Summary: finish.Summary, Usage: finish.Usage,
	})
}

// RecordParent writes the child's link to its parent into the child's
// transcript. A child that runs again writes a new link for the new run.
func RecordParent(child entryLog, link ParentLink) error {
	return child.AppendEntry(ParentRecordType, link)
}

// ReadParent returns the child's latest parent link; false when it has none.
func ReadParent(ctx context.Context, child entryLog) (ParentLink, bool, error) {
	entries, err := child.Entries(ctx, ParentRecordType)
	if err != nil || len(entries) == 0 {
		return ParentLink{}, false, err
	}
	var link ParentLink
	if err := json.Unmarshal(entries[len(entries)-1].Data, &link); err != nil {
		return ParentLink{}, false, fmt.Errorf("read the parent link: %w", err)
	}
	return link, true, nil
}
