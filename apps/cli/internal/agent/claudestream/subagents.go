package claudestream

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// ErrSubagentNotFound reports a sub-agent the session does not have.
var ErrSubagentNotFound = errors.New("claude session has no such sub-agent")

// subagentMeta is the part of a sub-agent's .meta.json the session reads.
type subagentMeta struct {
	AgentType   string `json:"agentType"`
	Description string `json:"description"`
	ToolUseID   string `json:"toolUseId"`
	Finished    bool   `json:"finished"`
}

// Subagents lists the session's sub-agents, oldest first: the ones in its
// transcript folder, updated with what this process saw.
func (s *Session) Subagents() ([]Subagent, error) {
	dir, err := s.subagentDir()
	if err != nil {
		return nil, err
	}
	stored, err := readSubagents(dir)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	live := s.translator.Subagents()
	s.mu.Unlock()
	byID := map[string]int{}
	for i, run := range stored {
		byID[run.ID] = i
	}
	for _, run := range live {
		if i, ok := byID[run.ID]; ok {
			stored[i] = run
		} else {
			stored = append(stored, run)
		}
	}
	slices.SortStableFunc(stored, func(a, b Subagent) int { return int(a.StartedAt - b.StartedAt) })
	return stored, nil
}

// ChildMessages pages a sub-agent's transcript backwards from beforeEntryID.
func (s *Session) ChildMessages(id, beforeEntryID string, limit int) (conversation.MessagePage, error) {
	dir, err := s.subagentDir()
	if err != nil {
		return conversation.MessagePage{}, err
	}
	if dir == "" || !validAgentID(id) {
		return Page(nil, beforeEntryID, limit)
	}
	messages, err := readHistory(filepath.Join(dir, "agent-"+id+".jsonl"), true)
	if err != nil {
		return conversation.MessagePage{}, err
	}
	return Page(messages, beforeEntryID, limit)
}

// ChildRunning says a sub-agent's stream has a turn open in this process.
func (s *Session) ChildRunning(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.translator.ChildRunning(id)
}

// FindSubagent returns one of the session's sub-agents.
func (s *Session) FindSubagent(id string) (Subagent, error) {
	runs, err := s.Subagents()
	if err != nil {
		return Subagent{}, err
	}
	for _, run := range runs {
		if run.ID == id {
			return run, nil
		}
	}
	return Subagent{}, fmt.Errorf("%w: %s", ErrSubagentNotFound, id)
}

// SubscribeChild registers listener for one sub-agent's stream events.
func (s *Session) SubscribeChild(id string, listener func(conversation.Event)) func() {
	s.mu.Lock()
	defer s.mu.Unlock()
	key := s.nextID
	s.nextID++
	if s.childListeners[id] == nil {
		s.childListeners[id] = map[int]func(conversation.Event){}
	}
	s.childListeners[id][key] = listener
	return func() {
		s.mu.Lock()
		delete(s.childListeners[id], key)
		if len(s.childListeners[id]) == 0 {
			delete(s.childListeners, id)
		}
		s.mu.Unlock()
	}
}

// childDeliveryLocked takes the sub-agents' new events with their listeners.
func (s *Session) childDeliveryLocked() func() {
	events := s.translator.TakeChildEvents()
	if len(events) == 0 {
		return func() {}
	}
	type delivery struct {
		listeners []func(conversation.Event)
		event     conversation.Event
	}
	out := make([]delivery, 0, len(events))
	for _, event := range events {
		listeners := make([]func(conversation.Event), 0, len(s.childListeners[event.ChildID]))
		for _, listener := range s.childListeners[event.ChildID] {
			listeners = append(listeners, listener)
		}
		out = append(out, delivery{listeners: listeners, event: event.Event})
	}
	return func() {
		for _, d := range out {
			deliver(d.listeners, d.event)
		}
	}
}

// subagentDir is the session's sub-agent transcript folder; "" before the
// session has a transcript.
func (s *Session) subagentDir() (string, error) {
	path, err := s.opts.Transcript()
	if err != nil {
		return "", fmt.Errorf("find claude transcript: %w", err)
	}
	if path == "" {
		return "", nil
	}
	return filepath.Join(strings.TrimSuffix(path, ".jsonl"), "subagents"), nil
}

// readSubagents reads the sub-agents a transcript folder holds; a sub-agent
// that did not finish there is shown as cancelled until this process says
// otherwise.
func readSubagents(dir string) ([]Subagent, error) {
	if dir == "" {
		return nil, nil
	}
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read claude sub-agents: %w", err)
	}
	var out []Subagent
	for _, entry := range entries {
		id, ok := strings.CutSuffix(strings.TrimPrefix(entry.Name(), "agent-"), ".meta.json")
		if !ok || !strings.HasPrefix(entry.Name(), "agent-") || !validAgentID(id) {
			continue
		}
		run, err := readSubagent(dir, id)
		if err != nil {
			continue // a sub-agent being written or damaged is left out
		}
		out = append(out, run)
	}
	return out, nil
}

func readSubagent(dir, id string) (Subagent, error) {
	data, err := os.ReadFile(filepath.Join(dir, "agent-"+id+".meta.json"))
	if err != nil {
		return Subagent{}, err
	}
	var meta subagentMeta
	if err := json.Unmarshal(data, &meta); err != nil {
		return Subagent{}, err
	}
	run := Subagent{
		ID: id, ToolCallID: meta.ToolUseID, Role: meta.AgentType, Description: meta.Description, Status: "cancelled",
	}
	if meta.Finished {
		run.Status = "completed"
	}
	messages, err := readHistory(filepath.Join(dir, "agent-"+id+".jsonl"), true)
	if err != nil {
		return Subagent{}, err
	}
	for _, message := range messages {
		switch {
		case message.Role == conversation.RoleUser && run.Prompt == "":
			run.Prompt = conversation.TextOf(&message)
			run.StartedAt = message.Timestamp
		case message.Role == conversation.RoleAssistant:
			if text := conversation.TextOf(&message); text != "" {
				run.Summary = text
			}
			run.FinishedAt = message.Timestamp
		}
	}
	if !meta.Finished {
		run.FinishedAt = 0
	}
	return run, nil
}

// validAgentID keeps an agent id from naming a path outside the folder.
func validAgentID(id string) bool {
	return id != "" && !strings.ContainsAny(id, `/\.`)
}
