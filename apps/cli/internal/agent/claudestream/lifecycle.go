package claudestream

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/transcript"
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/ui"
	"yishan/apps/cli/internal/platform/shellenv"
	"yishan/apps/cli/internal/sandbox"
)

// baseArgs run Claude Code as a stream-json host; see the design, section 1.
// Every permission ask comes to the session as can_use_tool.
var baseArgs = []string{
	"-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
	"--include-partial-messages", "--permission-prompt-tool", "stdio",
}

// ensureProcessLocked starts the process unless one runs.
func (s *Session) ensureProcessLocked(ctx context.Context) error {
	if s.proc != nil {
		return nil
	}
	args, err := s.startArgsLocked()
	if err != nil {
		return err
	}
	command, err := s.prepareLocked(ctx, args)
	if err != nil {
		return err
	}
	proc, err := startProcess(spawn{
		Binary: command.Binary,
		Args:   command.Args,
		Env:    append(sessionEnv(s.opts.Env), command.Env...),
		CWD:    s.opts.CWD,
	})
	if err != nil {
		command.Release()
		return err
	}
	proc.serve(processHandlers{
		line: func(raw []byte) { s.handleLine(proc, raw) },
		exited: func(err error, stderr string) {
			command.Release()
			s.handleExit(proc, err, stderr)
		},
	})
	s.proc, s.command = proc, command
	s.translator.ProcessRestarted()
	if err := s.handshakeLocked(ctx, proc); err != nil {
		s.proc = nil
		proc.close(0)
		return err
	}
	s.startIdleLocked()
	return nil
}

// startArgsLocked are the arguments of a new process: with --resume once the
// session has a transcript, else with --session-id.
func (s *Session) startArgsLocked() ([]string, error) {
	path, err := s.opts.Transcript()
	if err != nil {
		return nil, fmt.Errorf("find claude transcript: %w", err)
	}
	args := append([]string{}, baseArgs...)
	if s.state.PermissionMode != "" {
		// The chat has a mode: keep it across --resume and idle restarts.
		args = append(args, "--permission-mode", s.state.PermissionMode)
	}
	if path != "" {
		args = append(args, "--resume", s.opts.SessionID)
	} else {
		args = append(args, "--session-id", s.opts.SessionID)
	}
	args = append(args, s.controlArgsLocked()...)
	if s.opts.ReadOnly {
		args = append(args, readOnlyArgs()...)
	}
	if s.suggesting = s.suggestionsOn(); s.suggesting {
		args = append(args, "--prompt-suggestions", "true")
	}
	return append(args, s.opts.ExtraArgs...), nil
}

// prepareLocked lets Prepare wrap the command of one start. The user is told
// once why a sandbox they chose is not used.
func (s *Session) prepareLocked(ctx context.Context, args []string) (sandbox.Command, error) {
	if s.opts.Prepare == nil {
		return sandbox.Command{Binary: s.opts.Binary, Args: args}, nil
	}
	command, err := s.opts.Prepare(ctx, s.opts.Binary, args)
	if err != nil {
		return sandbox.Command{}, fmt.Errorf("start claude: %w", err)
	}
	if command.Notice != "" && command.Notice != s.sandboxNotice && s.opts.UI != nil {
		s.opts.UI.Notify(command.Notice, ui.LevelWarning)
	}
	s.sandboxNotice = command.Notice
	return command, nil
}

// sessionEnv marks the process as Yishan's SDK host, not a nested
// interactive Claude Code.
func sessionEnv(env []string) []string {
	out := make([]string, 0, len(env)+1)
	for _, entry := range env {
		if !strings.HasPrefix(entry, "CLAUDECODE=") {
			out = append(out, entry)
		}
	}
	return shellenv.Upsert(out, "CLAUDE_CODE_ENTRYPOINT", transcript.ClaudeYishanEntrypoint)
}

// handshakeLocked sends initialize, then reads the model and effort in
// effect. The initialize reply holds the account; only the permission mode,
// the models, the commands and the agents are read from it.
func (s *Session) handshakeLocked(ctx context.Context, proc *process) error {
	ctx, cancel := context.WithTimeout(ctx, handshakeTimeout)
	defer cancel()
	reply, err := proc.request(ctx, map[string]any{"subtype": "initialize", "hooks": map[string]any{}})
	if err != nil {
		if tail := strings.TrimSpace(proc.stderr.String()); tail != "" {
			return fmt.Errorf("start claude session: %w: %s", err, tail)
		}
		return fmt.Errorf("start claude session: %w", err)
	}
	var init initReply
	_ = json.Unmarshal(reply, &init)
	if models := init.models(); len(models) > 0 {
		s.models = models
	}
	if commands := init.commands(); commands != nil {
		s.commands = commands
	}
	if agents := init.agents(); agents != nil {
		s.agents = agents
	}
	if err := s.startModeLocked(ctx, proc, init.PermissionMode); err != nil {
		return fmt.Errorf("start claude session: %w", err)
	}
	applied := s.readApplied(ctx, proc)
	if applied.Applied.Model != "" {
		s.translator.Model = applied.Applied.Model
	}
	if applied.Applied.Effort != "" {
		s.state.Effort = applied.Applied.Effort
	}
	if used, ok := s.readContextUsage(ctx, proc); ok {
		s.noteContextLocked(used)
	}
	return nil
}

// handleLine answers the CLI's control requests and translates the rest.
func (s *Session) handleLine(proc *process, raw []byte) {
	var l line
	if json.Unmarshal(raw, &l) != nil {
		return
	}
	switch l.Type {
	case "control_request":
		s.answerControl(proc, l)
		return
	case "control_cancel_request":
		s.withdrawAsk(l.RequestID)
		return
	}
	s.deliverMu.Lock()
	defer s.deliverMu.Unlock()
	s.mu.Lock()
	if s.proc != proc || s.stopped {
		s.mu.Unlock()
		return
	}
	events := s.translator.Handle(raw)
	if l.Type == "system" && (l.Subtype == "init" || l.Subtype == "status") {
		events = append(events, s.setPermissionModeLocked(l.PermissionMode)...)
	}
	wake := s.afterEventsLocked(events)
	listeners := s.listenersLocked()
	deliverChildren := s.childDeliveryLocked()
	s.mu.Unlock()
	deliver(listeners, events...)
	deliverChildren()
	wake()
	if l.Type == "result" && s.opts.TurnEnded != nil {
		s.opts.TurnEnded(s)
	}
}

// answerControl asks the user about tool calls and refuses the requests
// Yishan does not serve.
func (s *Session) answerControl(proc *process, l line) {
	var body controlRequestBody
	_ = json.Unmarshal(l.Request, &body)
	if body.Subtype == "can_use_tool" {
		var req canUseTool
		_ = json.Unmarshal(l.Request, &req)
		s.startAsk(proc, l.RequestID, req)
		return
	}
	logRefusal(s.opts.SessionID, proc.refuse(l.RequestID, "Yishan does not support "+body.Subtype))
}

// afterEventsLocked wakes Abort, and starts the idle clock when a turn or a
// compaction ends. The returned wake hands Compact its result once the events
// are delivered.
func (s *Session) afterEventsLocked(events []conversation.Event) (wake func()) {
	wake = func() {}
	for _, event := range events {
		switch event := event.(type) {
		case conversation.EventAgentStart:
			s.stopIdleLocked()
		case conversation.EventAgentSettled:
			close(s.settled)
			s.settled = make(chan struct{})
			s.startIdleLocked()
		case conversation.EventCompactionEnd:
			wake = s.compactionEndedLocked(event)
		}
	}
	if s.compacted == nil && !s.translator.Busy() && s.idle == nil && s.proc != nil {
		s.startIdleLocked() // a compaction the host asked for ended
	}
	return wake
}

// handleExit ends a turn the process left running. An exit the session
// asked for (stop, idle reap) shows nothing; the next prompt starts a new
// process with --resume.
func (s *Session) handleExit(proc *process, err error, stderr string) {
	s.deliverMu.Lock()
	defer s.deliverMu.Unlock()
	s.mu.Lock()
	if s.proc != proc || s.stopped {
		s.mu.Unlock()
		return
	}
	s.proc = nil
	s.stopIdleLocked()
	s.releaseAsksLocked()
	log.Warn().Err(err).Str("sessionId", s.opts.SessionID).Str("stderr", stderr).Msg("claude session: process exited")
	var events []conversation.Event
	wake := func() {}
	if s.translator.Busy() {
		message := "Claude Code exited unexpectedly"
		if tail := strings.TrimSpace(stderr); tail != "" {
			message += ": " + lastLines(tail, 5)
		}
		events = s.translator.Handle(crashResult(message))
		wake = s.afterEventsLocked(events)
		s.stopIdleLocked() // no process to reap
	}
	events = append(events, s.translator.ProcessEnded()...)
	listeners := s.listenersLocked()
	s.mu.Unlock()
	deliver(listeners, events...)
	wake()
}

func crashResult(message string) []byte {
	raw, _ := json.Marshal(map[string]any{
		"type": "result", "subtype": "error_during_execution", "is_error": true, "errors": []string{message},
	})
	return raw
}

func lastLines(text string, n int) string {
	lines := strings.Split(text, "\n")
	return strings.Join(lines[max(0, len(lines)-n):], "\n")
}

// limitsRestartNotice tells the user why the process started again.
const limitsRestartNotice = "Claude Code started again with the changed write and network limits."

// restartForLimits ends an idle process whose sandbox no longer matches the
// user's limits: macOS keeps the rules a process started with. The next start
// resumes the conversation under the new ones. A process whose prompt
// suggestions setting changed starts again too, without a notice. A running
// turn or a waiting side question keeps the process, so the next prompt after
// them restarts it. It runs before Prompt takes its locks, as the process's
// exit takes them.
func (s *Session) restartForLimits(ctx context.Context) {
	s.mu.Lock()
	proc, command := s.proc, s.command
	idle := proc != nil && !s.stopped && !s.translator.Busy() && s.sideQuestions == 0
	suggestionsChanged := s.suggesting != s.suggestionsOn()
	s.mu.Unlock()
	if !idle {
		return
	}
	limitsChanged := command.LimitsChanged(ctx)
	if !limitsChanged && !suggestionsChanged {
		return
	}
	s.mu.Lock()
	if s.proc != proc || s.stopped || s.translator.Busy() || s.sideQuestions > 0 {
		s.mu.Unlock()
		return
	}
	s.proc = nil
	s.stopIdleLocked()
	s.mu.Unlock()
	proc.close(stopGrace)
	log.Info().Str("sessionId", s.opts.SessionID).Bool("limits", limitsChanged).
		Msg("claude session: restart for changed start settings")
	if limitsChanged && s.opts.UI != nil {
		s.opts.UI.Notify(limitsRestartNotice, ui.LevelInfo)
	}
}

// suggestionsOn reports whether a process started now suggests prompts.
func (s *Session) suggestionsOn() bool {
	return s.opts.PromptSuggestions != nil && s.opts.PromptSuggestions()
}

func (s *Session) startIdleLocked() {
	s.stopIdleLocked()
	proc := s.proc
	if proc == nil {
		return
	}
	s.idle = time.AfterFunc(s.opts.IdleTimeout, func() { s.reap(proc) })
}

func (s *Session) stopIdleLocked() {
	if s.idle != nil {
		s.idle.Stop()
		s.idle = nil
	}
}

// reap ends an idle process; the session stays open.
func (s *Session) reap(proc *process) {
	s.mu.Lock()
	if s.proc != proc || s.stopped || s.translator.Busy() || s.sideQuestions > 0 {
		s.mu.Unlock()
		return
	}
	s.proc = nil
	s.idle = nil
	s.mu.Unlock()
	proc.close(stopGrace)
}
