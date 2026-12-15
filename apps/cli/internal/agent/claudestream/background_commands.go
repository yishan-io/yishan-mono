package claudestream

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"
	"slices"
	"time"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// BackgroundCommand is a shell command Claude Code runs in the background: a
// Bash call with run_in_background. Its id is the CLI's task id.
type BackgroundCommand struct {
	ID         string
	ToolCallID string
	// Description is the Bash call's own description of the command.
	Description string
	// Status is "running", "completed", "failed" or "stopped".
	Status string
	// Summary is the CLI's line about the end, such as the exit code.
	Summary string
	// StartedAt and FinishedAt are Unix milliseconds; FinishedAt is 0 while it runs.
	StartedAt, FinishedAt int64
}

const commandRunning = "running"

// ErrBackgroundCommandNotFound reports a background command the session does not run.
var ErrBackgroundCommandNotFound = errors.New("claude session runs no such background command")

// StopBackgroundCommand asks the CLI to stop a background command, as its
// TaskStop tool does. The end comes as the command's event.
func (s *Session) StopBackgroundCommand(ctx context.Context, id string) error {
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return ErrSessionClosed
	}
	command, ok := s.translator.commands[id]
	running := ok && command.Status == commandRunning
	proc := s.proc
	s.mu.Unlock()
	if !running || proc == nil {
		return fmt.Errorf("%w: %s", ErrBackgroundCommandNotFound, id)
	}
	if _, err := proc.request(ctx, map[string]any{"subtype": "stop_task", "task_id": id}); err != nil {
		return fmt.Errorf("stop claude background command: %w", err)
	}
	return nil
}

// commandStatus maps a background task's final status to a command's.
func commandStatus(status string) string {
	switch status {
	case "completed", "failed":
		return status
	case "killed", "stopped", "cancelled":
		return "stopped"
	}
	return "failed"
}

// BackgroundCommands returns the background commands this translator saw.
func (t *Translator) BackgroundCommands() []BackgroundCommand {
	out := make([]BackgroundCommand, 0, len(t.commands))
	for _, command := range t.commands {
		out = append(out, *command)
	}
	return out
}

// commandStarted tracks a shell task the CLI runs in the background; one the
// CLI runs in the foreground ends with its tool result.
func (t *Translator) commandStarted(l line) []conversation.Event {
	if !l.IsBackgrounded || l.TaskID == "" {
		return nil
	}
	command := &BackgroundCommand{
		ID: l.TaskID, ToolCallID: l.ToolUseID, Description: l.Description,
		Status: commandRunning, StartedAt: time.Now().UnixMilli(),
	}
	t.commands[command.ID] = command
	return []conversation.Event{commandEvent(command)}
}

// commandEnded ends a background command; it reports false for a task that is not one.
func (t *Translator) commandEnded(l line) ([]conversation.Event, bool) {
	command, ok := t.commands[l.TaskID]
	if !ok {
		return nil, false
	}
	status := "completed"
	if l.Status != nil {
		status = commandStatus(*l.Status)
	}
	command.Status, command.Summary, command.FinishedAt = status, l.Summary, time.Now().UnixMilli()
	return []conversation.Event{commandEvent(command)}, true
}

// ProcessEnded stops the background commands of a process that exited: the
// CLI's shells end with it.
func (t *Translator) ProcessEnded() []conversation.Event {
	t.subs.background = 0
	var out []conversation.Event
	for _, command := range t.commands {
		if command.Status == commandRunning {
			command.Status, command.FinishedAt = "stopped", time.Now().UnixMilli()
			out = append(out, commandEvent(command))
		}
	}
	return out
}

func commandEvent(command *BackgroundCommand) conversation.EventBackgroundCommand {
	return conversation.EventBackgroundCommand{
		TaskID: command.ID, ToolCallID: command.ToolCallID, Description: command.Description,
		Status: command.Status, Summary: command.Summary,
	}
}

// BackgroundCommands lists the session's background commands, oldest first:
// the ones in its transcript, updated with what this process saw. A command
// the transcript leaves running that this session did not see is stopped: it
// ran in a process that is gone.
func (s *Session) BackgroundCommands() ([]BackgroundCommand, error) {
	path, err := s.opts.Transcript()
	if err != nil {
		return nil, fmt.Errorf("find claude transcript: %w", err)
	}
	stored, err := readBackgroundCommands(path)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	live := s.translator.BackgroundCommands()
	s.mu.Unlock()
	byID := map[string]int{}
	for i, command := range stored {
		byID[command.ID] = i
		if command.Status == commandRunning {
			stored[i].Status = "stopped"
		}
	}
	for _, command := range live {
		if i, ok := byID[command.ID]; ok {
			stored[i] = command
		} else {
			stored = append(stored, command)
		}
	}
	slices.SortStableFunc(stored, func(a, b BackgroundCommand) int { return int(a.StartedAt - b.StartedAt) })
	return stored, nil
}

// commandRecord holds the transcript record fields the background command
// reader reads.
type commandRecord struct {
	Type        string          `json:"type"`
	Timestamp   string          `json:"timestamp"`
	IsSidechain bool            `json:"isSidechain"`
	Operation   string          `json:"operation"`
	Content     json.RawMessage `json:"content"`
	Message     *apiMessage     `json:"message"`
	Result      *commandResult  `json:"toolUseResult"`
}

// commandResult is the part of a tool result record that names a background
// task: a Bash call that went to the background, or a TaskStop that stopped one.
type commandResult struct {
	BackgroundTaskID string `json:"backgroundTaskId"`
	TaskID           string `json:"task_id"`
	TaskType         string `json:"task_type"`
}

// UnmarshalJSON leaves a result that is not an object (some tools return a
// string) empty instead of failing the record.
func (r *commandResult) UnmarshalJSON(raw []byte) error {
	type plain commandResult
	var out plain
	if json.Unmarshal(raw, &out) == nil {
		*r = commandResult(out)
	}
	return nil
}

// readBackgroundCommands reads the background commands a transcript tells
// of. A Bash result names a command's task; the CLI queues a
// <task-notification> when it ends, and a TaskStop result tells of one
// stopped, which gets no notification.
func readBackgroundCommands(path string) ([]BackgroundCommand, error) {
	handle, err := os.Open(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		return nil, fmt.Errorf("open claude transcript: %w", err)
	}
	defer handle.Close()
	r := &commandReader{byID: map[string]int{}, descriptions: map[string]string{}}
	reader := bufio.NewReaderSize(handle, 256<<10)
	for {
		raw, readErr := reader.ReadBytes('\n')
		r.add(bytes.TrimSpace(raw))
		if errors.Is(readErr, io.EOF) {
			return r.commands, nil
		}
		if readErr != nil {
			return nil, fmt.Errorf("read claude transcript: %w", readErr)
		}
	}
}

type commandReader struct {
	commands []BackgroundCommand
	byID     map[string]int
	// descriptions are the Bash calls' descriptions, by tool call id.
	descriptions map[string]string
}

var commandMarkers = [][]byte{[]byte(`"backgroundTaskId"`), []byte(`"local_bash"`), []byte(`<task-notification>`),
	[]byte(`"run_in_background"`)}

func (r *commandReader) add(raw []byte) {
	if !slices.ContainsFunc(commandMarkers, func(marker []byte) bool { return bytes.Contains(raw, marker) }) {
		return
	}
	var record commandRecord
	if json.Unmarshal(raw, &record) != nil || record.IsSidechain {
		return
	}
	switch record.Type {
	case "assistant":
		r.addCalls(record)
	case "user":
		r.addResult(record)
	case "queue-operation":
		if record.Operation == "enqueue" {
			r.addNotification(record)
		}
	}
}

func (r *commandReader) addCalls(record commandRecord) {
	if record.Message == nil {
		return
	}
	for _, block := range blocks(record.Message.Content) {
		var input struct {
			Description string `json:"description"`
		}
		if block.Type == "tool_use" && block.Name == "Bash" && json.Unmarshal(block.Input, &input) == nil {
			r.descriptions[block.ID] = input.Description
		}
	}
}

func (r *commandReader) addResult(record commandRecord) {
	if record.Result == nil || record.Message == nil {
		return
	}
	at := parseTimestamp(record.Timestamp)
	if id := record.Result.BackgroundTaskID; id != "" {
		if _, seen := r.byID[id]; seen {
			return
		}
		var toolCallID string
		for _, block := range blocks(record.Message.Content) {
			if block.Type == "tool_result" {
				toolCallID = block.ToolUseID
			}
		}
		r.byID[id] = len(r.commands)
		r.commands = append(r.commands, BackgroundCommand{
			ID: id, ToolCallID: toolCallID, Description: r.descriptions[toolCallID],
			Status: commandRunning, StartedAt: at,
		})
		return
	}
	if record.Result.TaskType == "local_bash" {
		r.end(record.Result.TaskID, "stopped", "", at)
	}
}

var notificationTags = regexp.MustCompile(`(?s)<(task-id|status|summary)>(.*?)</(?:task-id|status|summary)>`)

func (r *commandReader) addNotification(record commandRecord) {
	var content string
	if json.Unmarshal(record.Content, &content) != nil {
		return
	}
	fields := map[string]string{}
	for _, match := range notificationTags.FindAllStringSubmatch(content, -1) {
		fields[match[1]] = match[2]
	}
	r.end(fields["task-id"], commandStatus(fields["status"]), fields["summary"], parseTimestamp(record.Timestamp))
}

// end ends a running command; an end told twice keeps the first.
func (r *commandReader) end(id, status, summary string, at int64) {
	i, ok := r.byID[id]
	if !ok || r.commands[i].Status != commandRunning {
		return
	}
	command := &r.commands[i]
	command.Status, command.Summary, command.FinishedAt = status, summary, at
}
