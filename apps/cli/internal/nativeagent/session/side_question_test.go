package session

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/canceltest"
)

// seen records the provider messages of a request and answers with response.
func seen(into *[]ai.Message, response ai.FauxResponse) ai.FauxResponseStep {
	return ai.FauxFactoryStep(func(
		transcript ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model,
	) (ai.AssistantMessage, error) {
		*into = transcript.Messages()
		return response.AssistantMessage(), nil
	})
}

func saying(text string) ai.FauxResponse {
	return ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxText(text)}, StopReason: "stop"}
}

func wire(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	mustNoErr(t, err)
	return string(raw)
}

func TestSideQuestion_SendsTheConversationAndLeavesItUnchanged(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	var side, next []ai.Message
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 0,
		reply("main answer"), seen(&side, saying("side answer")), seen(&next, saying("more"))))
	promptAndWait(t, s, "main question")
	messages, transcript := wire(t, s.inner.Messages()), readFile(t, s.Path())
	files, err := s.deps.History.List(s.services.CWD())
	mustNoErr(t, err)

	earlier := []SideExchange{{Question: "first?", Answer: "first answer"}}
	answer, err := s.SideQuestion(t.Context(), "why?", earlier, nil)
	if err != nil || answer != "side answer" {
		t.Fatalf("answer = %q, %v", answer, err)
	}
	if got := wire(t, s.inner.Messages()); got != messages {
		t.Fatalf("messages changed:\n%s\n%s", messages, got)
	}
	if got := readFile(t, s.Path()); got != transcript {
		t.Fatalf("transcript changed:\n%s", got)
	}
	if after, err := s.deps.History.List(s.services.CWD()); err != nil || len(after) != len(files) {
		t.Fatalf("sessions = %+v, %v, want %d", after, err, len(files))
	}
	tail := wire(t, side[3:]) // after the prompt, the question and its answer
	for _, want := range []string{`"toolsAdded":[{"name":"grep"`, "first?", "first answer", "why?"} {
		if !strings.Contains(tail, want) {
			t.Errorf("the request ends with %s, without %q", tail, want)
		}
	}

	// The next main request starts as the side request did, so both hit the
	// provider's prompt cache.
	promptAndWait(t, s, "go on")
	if len(side) < 3 || wire(t, side[:3]) != wire(t, next[:3]) {
		t.Fatalf("prefixes differ:\nside %s\nmain %s", wire(t, side[:3]), wire(t, next[:3]))
	}
}

func TestSideQuestion_SeesTheSummaryOfACompaction(t *testing.T) {
	f := newFixture(t, fixtureOptions{settings: `{"compaction":{"keepRecentTokens":20,"reserveTokens":100}}`})
	var side []ai.Message
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 0,
		reply(strings.Repeat("old ", 200)), reply(strings.Repeat("recent ", 50)),
		reply("the summary"), reply("the summary"),
		seen(&side, saying("aside"))))
	promptAndWait(t, s, "first "+strings.Repeat("a ", 200))
	promptAndWait(t, s, "second")
	_, err := s.Compact(t.Context(), "")
	mustNoErr(t, err)
	if _, err := s.SideQuestion(t.Context(), "why?", nil, nil); err != nil {
		t.Fatal(err)
	}
	if sent := wire(t, side); !strings.Contains(sent, "the summary") || strings.Contains(sent, "old old") {
		t.Fatalf("sent %s", sent)
	}
}

func TestSideQuestion_AnswersBeforeTheFirstTurn(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	var side []ai.Message
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 0, seen(&side, saying("hi"))))
	if answer, err := s.SideQuestion(t.Context(), "who?", nil, nil); err != nil || answer != "hi" {
		t.Fatalf("answer = %q, %v", answer, err)
	}
	if !strings.Contains(wire(t, side[0]), "Yishan's coding agent") {
		t.Fatalf("no system prompt: %s", wire(t, side))
	}
}

func TestSideQuestion_ReadsAndSearchesButRefusesTheRest(t *testing.T) {
	ran := false
	other := extension.NamedInlineExtension{Name: "other", Factory: func(api extension.API) error {
		api.RegisterTool(extension.ToolDefinition{
			Name: "mcp_other", Label: "other", Description: "other", Parameters: json.RawMessage(`{"type":"object"}`),
			Execute: func(
				context.Context, string, json.RawMessage, extension.AgentToolUpdateCallback,
			) (extension.AgentToolResult, error) {
				ran = true
				return extension.AgentToolResult{}, nil
			},
		})
		return nil
	}}
	f := newFixture(t, fixtureOptions{extensions: []extension.InlineExtension{other}})
	cwd := f.workspace(t, "s")
	mustNoErr(t, os.WriteFile(filepath.Join(cwd, "notes.txt"), []byte("the needle is here\n"), 0o600))
	var results []ai.Message
	s := f.open(t, "s", cwd, f.fauxModel(t, 0,
		callTool("read", map[string]any{"path": "notes.txt"}),
		callTool("ls", map[string]any{}),
		callTool("write", map[string]any{"path": "new.txt", "content": "x"}),
		callTool("edit", map[string]any{
			"path": "notes.txt", "edits": []map[string]any{{"oldText": "needle", "newText": "x"}},
		}),
		callTool("bash", map[string]any{"command": "touch new.txt"}),
		callTool("mcp_other", map[string]any{}),
		seen(&results, saying("done")),
	))
	if _, err := s.SideQuestion(t.Context(), "look", nil, nil); err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for _, message := range results {
		if result, ok := message.(ai.ToolResultMessage); ok {
			got[result.ToolName] = fmt.Sprint(result.IsError, " ", wire(t, result.Content))
		}
	}
	for tool, want := range map[string]string{
		"read": "false", "ls": "notes.txt",
		"write": "write was refused", "edit": "edit was refused", "bash": "bash was refused",
		"mcp_other": "mcp_other was refused",
	} {
		if !strings.Contains(got[tool], want) {
			t.Errorf("%s = %q, want %q", tool, got[tool], want)
		}
	}
	if _, err := os.Stat(filepath.Join(cwd, "new.txt")); !os.IsNotExist(err) || ran {
		t.Fatalf("a refused tool ran: %v, %v", err, ran)
	}
	if content := readFile(t, filepath.Join(cwd, "notes.txt")); content != "the needle is here\n" {
		t.Fatalf("notes.txt = %q", content)
	}
}

func TestSideQuestion_WorksWhileATurnRunsATool(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	f := newFixture(t, fixtureOptions{extensions: []extension.InlineExtension{stuckTool(started, release)}})
	var side []ai.Message
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 0,
		callTool("stuck", map[string]any{}), seen(&side, saying("aside")), reply("main done")))
	_, err := s.Prompt(t.Context(), "go", PromptOptions{})
	mustNoErr(t, err)
	<-started
	answer, err := s.SideQuestion(t.Context(), "what now?", nil, nil)
	if err != nil || answer != "aside" || !s.IsStreaming() {
		t.Fatalf("answer = %q, %v, streaming %v", answer, err, s.IsStreaming())
	}
	if slices.ContainsFunc(side, func(message ai.Message) bool { _, ok := message.(ai.AssistantMessage); return ok }) {
		t.Fatalf("the open tool call was sent: %s", wire(t, side))
	}
	close(release)
	waitIdle(t, s)
	if got := lastReply(s); got != "main done" {
		t.Fatalf("main reply = %q", got)
	}
}

func TestSideQuestion_ReportsTheTextSoFarAndCanBeCancelled(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	long := strings.Repeat("word ", 2000)
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 50, reply(long)))
	ctx, cancel := context.WithCancel(t.Context())
	var texts []string
	var cancelled time.Time
	_, err := s.SideQuestion(ctx, "why?", nil, func(text string) {
		if texts = append(texts, text); len(texts) == 3 {
			cancelled = time.Now()
			cancel()
		}
	})
	if !errors.Is(err, context.Canceled) || time.Since(cancelled) > canceltest.Bound {
		t.Fatalf("err = %v after %v", err, time.Since(cancelled))
	}
	if len(texts) < 3 || len(texts[2]) <= len(texts[0]) || !strings.HasPrefix(long, texts[2]) {
		t.Fatalf("texts = %q", texts)
	}
}

func TestSideQuestion_EndsWithTheSession(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 50, reply(strings.Repeat("word ", 2000))))
	started, ended := make(chan struct{}, 1), make(chan error, 1)
	go func() {
		_, err := s.SideQuestion(context.Background(), "why?", nil, func(string) {
			select {
			case started <- struct{}{}:
			default:
			}
		})
		ended <- err
	}()
	<-started
	s.Stop()
	select {
	case err := <-ended:
		if !errors.Is(err, ErrSessionClosed) {
			t.Fatalf("err = %v, want %v", err, ErrSessionClosed)
		}
	case <-time.After(canceltest.Bound):
		t.Fatal("the side question outlived its session")
	}
	if _, err := s.SideQuestion(t.Context(), "why?", nil, nil); !errors.Is(err, ErrSessionClosed) {
		t.Fatalf("err = %v, want %v", err, ErrSessionClosed)
	}
}

func TestSideQuestion_SaysWhyThereIsNoAnswer(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	failed := ai.FauxStaticStep(ai.FauxResponse{StopReason: "error", ErrorMessage: "context is too long"})
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 0, failed, reply("")))
	if _, err := s.SideQuestion(t.Context(), "why?", nil, nil); !errors.Is(err, ErrNoSideAnswer) ||
		!strings.Contains(err.Error(), "context is too long") {
		t.Fatalf("err = %v", err)
	}
	if _, err := s.SideQuestion(t.Context(), "why?", nil, nil); !errors.Is(err, ErrNoSideAnswer) {
		t.Fatalf("empty answer: err = %v", err)
	}
}

func TestCompleteMessages(t *testing.T) {
	user := agent.AgentMessage{User: &agent.UserMessage{}}
	calls := func(ids ...string) agent.AgentMessage {
		message := &agent.AssistantMessage{}
		for _, id := range ids {
			message.Content = append(message.Content, ai.ToolCall{ID: id})
		}
		return agent.AgentMessage{Assistant: message}
	}
	result := func(id string) agent.AgentMessage {
		return agent.AgentMessage{ToolResult: &agent.ToolResultMessage{ToolCallID: id}}
	}
	tests := []struct {
		name     string
		messages []agent.AgentMessage
		want     int
	}{
		{"empty", nil, 0},
		{"answered", []agent.AgentMessage{user, calls("a"), result("a"), calls()}, 4},
		{"results not read yet", []agent.AgentMessage{user, calls("a", "b"), result("a"), result("b")}, 4},
		{"one of two open", []agent.AgentMessage{user, calls("a", "b"), result("a")}, 1},
		{"open, then a user message", []agent.AgentMessage{user, calls("a"), user}, 3},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := len(completeMessages(test.messages)); got != test.want {
				t.Fatalf("kept %d messages, want %d", got, test.want)
			}
		})
	}
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile(path) //nolint:gosec // test file
	mustNoErr(t, err)
	return string(raw)
}
