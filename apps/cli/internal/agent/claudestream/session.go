package claudestream

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/ui"
	"yishan/apps/cli/internal/sandbox"
)

const (
	// DefaultIdleTimeout is how long an idle session keeps its process.
	DefaultIdleTimeout = 15 * time.Minute
	// stopGrace is how long a stopping process may take to exit on its own.
	stopGrace = 3 * time.Second
	// handshakeTimeout bounds the initialize request.
	handshakeTimeout = 30 * time.Second
)

var (
	// ErrSessionClosed reports a call on a stopped session.
	ErrSessionClosed = errors.New("claude session is stopped")
	// ErrAbortTimeout reports an interrupt the turn did not settle after.
	ErrAbortTimeout = errors.New("claude turn did not stop in time")
)

// Options open a session.
type Options struct {
	SessionID string
	CWD       string
	// Binary is the real claude executable, not Yishan's wrapper.
	Binary string
	Env    []string
	// ExtraArgs go after the stream-json flags (for example --add-dir).
	ExtraArgs []string
	// Prepare wraps the command of each process start in the sandbox the
	// user chose; nil starts Binary as it is.
	Prepare func(ctx context.Context, binary string, args []string) (sandbox.Command, error)
	// Transcript returns the session's transcript file, "" while none exists.
	Transcript func() (string, error)
	// IdleTimeout; zero means DefaultIdleTimeout.
	IdleTimeout time.Duration
	// UI asks the user to approve tool calls and answers AskUserQuestion; nil
	// denies every call that needs approval.
	UI ui.Port
	// TurnEnded is told after each turn the process ends; it must not block.
	TurnEnded func(*Session)
	// ReadOnly offers Claude only tools that read and search, and denies
	// every call that asks for approval.
	ReadOnly bool
	// PromptSuggestions reports, at each process start, whether Claude should
	// suggest the user's next prompt after a turn; nil means never.
	PromptSuggestions func() bool
}

// State is a session's current state.
type State struct {
	CWD            string
	Model          string
	PermissionMode string
	// Effort is the effort level in effect; empty when the CLI did not say.
	Effort      string
	IsStreaming bool
}

// Session is one Claude Code chat driven through stream-json. Its process
// starts with the session, ends when idle and starts again with --resume on
// the next prompt.
type Session struct {
	opts Options

	// deliverMu keeps events in order across the reader and Prompt.
	deliverMu sync.Mutex

	mu         sync.Mutex
	proc       *process
	translator *Translator
	listeners  map[int]func(conversation.Event)
	// childListeners take sub-agent stream events, by sub-agent id.
	childListeners map[string]map[int]func(conversation.Event)
	nextID         int
	state          State
	stopped        bool
	idle           *time.Timer
	// settled is closed when the running turn settles.
	settled chan struct{}
	// asks cancels the can_use_tool requests waiting for the user, by
	// request id.
	asks map[string]context.CancelCauseFunc
	// models are the models the CLI offers.
	models []Model
	// commands and agents are the slash commands and subagents the CLI
	// reported at its last start.
	commands []Command
	agents   []Agent
	// compacted takes the end of the compaction Compact waits for.
	compacted chan conversation.EventCompactionEnd
	// chosenModel and chosenEffort are what the user picked in this session;
	// a new process starts with them.
	chosenModel, chosenEffort string
	// sideQuestions counts the side questions waiting for their answer.
	sideQuestions int
	// sandboxNotice is the last notice of Prepare, so it is shown once.
	sandboxNotice string
	// command is how the running process was started.
	command sandbox.Command
	// suggesting is whether the running process suggests prompts.
	suggesting bool
}

// Open starts the session's process and completes the handshake, so a
// missing or broken claude fails the open.
func Open(ctx context.Context, opts Options) (*Session, error) {
	if opts.IdleTimeout <= 0 {
		opts.IdleTimeout = DefaultIdleTimeout
	}
	s := &Session{
		opts: opts, translator: NewTranslator(), listeners: map[int]func(conversation.Event){},
		state: State{CWD: opts.CWD}, settled: make(chan struct{}),
		asks:           map[string]context.CancelCauseFunc{},
		childListeners: map[string]map[int]func(conversation.Event){},
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ensureProcessLocked(ctx); err != nil {
		return nil, err
	}
	return s, nil
}

// ID is the session id, which is also Claude's session id.
func (s *Session) ID() string { return s.opts.SessionID }

// State returns the session's state.
func (s *Session) State() State {
	s.mu.Lock()
	defer s.mu.Unlock()
	state := s.state
	state.IsStreaming = s.translator.Running()
	state.Model = s.translator.Model
	return state
}

// Stats returns the session's counts.
func (s *Session) Stats() Stats {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.translator.Stats
}

// Subscribe registers listener for the session's events.
func (s *Session) Subscribe(listener func(conversation.Event)) func() {
	s.mu.Lock()
	defer s.mu.Unlock()
	id := s.nextID
	s.nextID++
	s.listeners[id] = listener
	return func() {
		s.mu.Lock()
		delete(s.listeners, id)
		s.mu.Unlock()
	}
}

// Image is a prompt image.
type Image struct {
	Data     string
	MimeType string
}

// Prompt sends input. It reports "started", or "queued" when a turn is
// running: Claude Code queues it.
func (s *Session) Prompt(ctx context.Context, text string, images []Image) (string, error) {
	s.restartForLimits(ctx)
	s.deliverMu.Lock()
	defer s.deliverMu.Unlock()
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return "", ErrSessionClosed
	}
	if err := s.ensureProcessLocked(ctx); err != nil {
		s.mu.Unlock()
		return "", err
	}
	s.translator.Stats.UserMessages++
	disposition := "started"
	if s.translator.Running() {
		disposition = "queued"
	}
	s.stopIdleLocked()
	proc := s.proc
	listeners := s.listenersLocked()
	s.mu.Unlock()
	content := promptContent(text, images)
	err := proc.send(map[string]any{
		"type": "user", "message": map[string]any{"role": "user", "content": content},
		"parent_tool_use_id": nil, "session_id": "",
	})
	if err != nil {
		return "", err
	}
	message := conversation.Message{
		Role: conversation.RoleUser, MessageID: uuid.NewString(), Timestamp: time.Now().UnixMilli(),
		Content: promptBlocks(text, images),
	}
	deliver(listeners, conversation.EventMessageStart{Message: message}, conversation.EventMessageEnd{Message: message})
	return disposition, nil
}

// Abort interrupts the running turn and waits until it settles.
func (s *Session) Abort(ctx context.Context) error {
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return ErrSessionClosed
	}
	if s.proc == nil || !s.translator.Running() {
		s.mu.Unlock()
		return nil
	}
	s.translator.MarkAborting()
	s.releaseAsksLocked()
	proc, settled := s.proc, s.settled
	s.mu.Unlock()
	if _, err := proc.request(ctx, map[string]any{"subtype": "interrupt"}); err != nil {
		if errors.Is(err, errProcessExited) {
			return nil // the exit settles the turn
		}
		return err
	}
	select {
	case <-settled:
		return nil
	case <-ctx.Done():
		return ErrAbortTimeout
	}
}

// Stop ends the session: a running turn is interrupted, then the process
// exits. It reports whether the process had to be killed.
func (s *Session) Stop() bool {
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return false
	}
	s.stopped = true
	s.stopIdleLocked()
	s.releaseAsksLocked()
	proc, running := s.proc, s.translator.Running()
	s.proc = nil
	s.mu.Unlock()
	if proc == nil {
		return false
	}
	if running {
		ctx, cancel := context.WithTimeout(context.Background(), stopGrace)
		_, _ = proc.request(ctx, map[string]any{"subtype": "interrupt"})
		cancel()
	}
	return proc.close(stopGrace)
}

// Messages pages the session's transcript backwards from beforeEntryID.
func (s *Session) Messages(_ context.Context, beforeEntryID string, limit int) (conversation.MessagePage, error) {
	path, err := s.opts.Transcript()
	if err != nil {
		return conversation.MessagePage{}, fmt.Errorf("find claude transcript: %w", err)
	}
	if path == "" {
		return Page(nil, beforeEntryID, limit)
	}
	messages, err := ReadHistory(path)
	if err != nil {
		return conversation.MessagePage{}, err
	}
	return Page(messages, beforeEntryID, limit)
}

func (s *Session) listenersLocked() []func(conversation.Event) {
	out := make([]func(conversation.Event), 0, len(s.listeners))
	for _, listener := range s.listeners {
		out = append(out, listener)
	}
	return out
}

func deliver(listeners []func(conversation.Event), events ...conversation.Event) {
	for _, event := range events {
		for _, listener := range listeners {
			listener(event)
		}
	}
}

func promptContent(text string, images []Image) []map[string]any {
	content := make([]map[string]any, 0, len(images)+1)
	for _, image := range images {
		content = append(content, map[string]any{"type": "image", "source": map[string]any{
			"type": "base64", "media_type": image.MimeType, "data": image.Data,
		}})
	}
	if strings.TrimSpace(text) != "" || len(content) == 0 {
		content = append(content, map[string]any{"type": "text", "text": text})
	}
	return content
}

func promptBlocks(text string, images []Image) []conversation.Block {
	blocks := make([]conversation.Block, 0, len(images)+1)
	for _, image := range images {
		blocks = append(blocks, conversation.Block{Kind: conversation.BlockImage, Data: image.Data,
			MimeType: image.MimeType})
	}
	if text != "" {
		blocks = append(blocks, conversation.Block{Kind: conversation.BlockText, Text: text})
	}
	return blocks
}

// logRefusal logs a control answer that could not be written.
func logRefusal(sessionID string, err error) {
	if err != nil {
		log.Debug().Err(err).Str("sessionId", sessionID).Msg("claude session: answer a control request")
	}
}
