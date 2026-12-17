// Package extract turns new parts of agent conversations, and the outcomes of
// finished tasks, into memory entries. A model reads the new text with a
// catalog of the entries the scope already has and answers with operations
// (create, update), which this package checks and applies through the memory
// service as one batch. A mark per source records how far it has read, so no
// part of a conversation is read twice.
package extract

import (
	"context"
	"time"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
)

// Sources of text to extract from.
const (
	// SourceYs is a ys agent session; the key is its session id.
	SourceYs = "ys"
	// SourceClaude is a Claude Code session; the key is its session id.
	SourceClaude = "claude"
	// SourceTask is a finished Local Task's outcome; the key is the task id.
	SourceTask = "task"
)

// Job asks for one source to be read.
type Job struct {
	Source string
	Key    string
	// WorkspaceID locates a ys session's project.
	WorkspaceID string
	ProjectID   string
	// TranscriptPath is a Claude session's transcript file.
	TranscriptPath string
	// Title and Text are a task's title and outcome.
	Title string
	Text  string
}

// Turn is one message of a conversation, as text.
type Turn struct {
	ID   string
	Role string
	Text string
}

// Memory is the memory service the extractor reads and writes; *memory.Service
// is one.
type Memory interface {
	Config() memory.Config
	List(ctx context.Context, t memory.Target, includeSuperseded bool) ([]entry.Entry, error)
	Save(ctx context.Context, req memory.SaveRequest) (entry.Entry, error)
	Supersede(ctx context.Context, origin memory.Origin, t memory.Target, slug string, by string) (entry.Entry,
		error)
	// RecordToolUse logs the entries a pass saved in the usage log.
	RecordToolUse(ctx context.Context, use memory.ToolUse) error
}

// Completer sends one prompt to a model: model is "provider/id", empty for
// the default.
type Completer interface {
	Complete(ctx context.Context, model, system, prompt string) (string, error)
}

// Marks stores how far each source was read; *store.Marks is one.
type Marks interface {
	Get(ctx context.Context, source, key string) (string, error)
	Set(ctx context.Context, source, key, mark string, at time.Time) error
}

// YsTranscripts reads a ys session after the entry after and returns its
// turns and the id of its last entry.
type YsTranscripts func(sessionID, after string) ([]Turn, string, error)

// Workspaces resolves a workspace's project.
type Workspaces func(ctx context.Context, workspaceID string) (projectID string, err error)
