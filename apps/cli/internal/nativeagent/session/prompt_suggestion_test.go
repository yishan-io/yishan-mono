package session

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Pi-in-Go/PiG/agent"
	"github.com/Pi-in-Go/PiG/ai"
)

func TestCleanSuggestion(t *testing.T) {
	for answer, want := range map[string]string{
		"run the tests":                "run the tests",
		"  \"commit and open a PR\"  ": "commit and open a PR",
		"把这个改动提交了":                     "把这个改动提交了",
		"bump it to v1.2 and tag it":   "bump it to v1.2 and tag it",
		"Does it work on Windows?":     "Does it work on Windows?",
		"":                             "",
		"run the tests.\nthen commit":  "",
		"Run the tests. Then commit.":  "",
		"先跑测试。然后提交。":                   "",
		"**run the tests**":            "",
		"- run the tests":              "",
		"use `go test`":                "",
		"I'll run the tests now":       "",
		"Let me check the logs":        "",
		"我来跑一下测试":                      "",
		"please go through every single file in the repo and fix each lint warning": "",
	} {
		if got := cleanSuggestion(answer); got != want {
			t.Errorf("cleanSuggestion(%q) = %q, want %q", answer, got, want)
		}
	}
}

func TestWorthSuggesting(t *testing.T) {
	user := agent.AgentMessage{User: &agent.UserMessage{Role: agent.RoleUser, Content: ai.UserText("hi")}}
	answer := func(stop ai.StopReason) agent.AgentMessage {
		return agent.AgentMessage{Assistant: &agent.AssistantMessage{Role: agent.RoleAssistant, StopReason: stop}}
	}
	result := agent.AgentMessage{ToolResult: &agent.ToolResultMessage{}}
	// afterOneTurn is a first turn answered, then the second prompt and last.
	afterOneTurn := func(last agent.AgentMessage) []agent.AgentMessage {
		return []agent.AgentMessage{user, answer(ai.StopReasonStop), user, last}
	}
	for name, tc := range map[string]struct {
		messages []agent.AgentMessage
		want     bool
	}{
		"second turn answered":  {afterOneTurn(answer(ai.StopReasonStop)), true},
		"first turn":            {[]agent.AgentMessage{user, answer(ai.StopReasonStop)}, false},
		"failed turn":           {afterOneTurn(answer(ai.StopReasonError)), false},
		"stopped turn":          {afterOneTurn(answer(ai.StopReasonAborted)), false},
		"ends in a tool result": {afterOneTurn(result), false},
		"empty":                 {nil, false},
	} {
		if got := worthSuggesting(tc.messages); got != tc.want {
			t.Errorf("%s: worthSuggesting = %v, want %v", name, got, tc.want)
		}
	}
}

func TestSuggestPrompt_AsksAfterTheConversationAndLeavesItUnchanged(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	var request, next []ai.Message
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 0,
		reply("one"), reply("two"), seen(&request, saying("now run the tests")), seen(&next, saying("ok"))))
	promptAndWait(t, s, "first")
	promptAndWait(t, s, "second")
	messages, transcript := wire(t, s.inner.Messages()), readFile(t, s.Path())

	suggestion, err := s.SuggestPrompt(t.Context())
	if err != nil || suggestion != "now run the tests" {
		t.Fatalf("suggestion = %q, %v", suggestion, err)
	}
	if wire(t, s.inner.Messages()) != messages || readFile(t, s.Path()) != transcript {
		t.Fatal("the suggestion reached the session")
	}
	if last := wire(t, request[len(request)-1]); !strings.Contains(last, "[Suggestion mode]") {
		t.Fatalf("the request ends with %s", last)
	}

	// The next main request starts as the suggestion request did, so both hit
	// the provider's prompt cache.
	promptAndWait(t, s, "go on")
	prefix := len(request) - 1
	if wire(t, request[:prefix]) != wire(t, next[:prefix]) {
		t.Fatalf("prefixes differ:\nsuggestion %s\nmain %s", wire(t, request[:prefix]), wire(t, next[:prefix]))
	}
}

func TestSuggestPrompt_SkipsTheFirstTurnWithoutARequest(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	s := f.open(t, "s", f.workspace(t, "s"), f.fauxModel(t, 0, reply("one")))
	promptAndWait(t, s, "first")
	if suggestion, err := s.SuggestPrompt(t.Context()); err != nil || suggestion != "" {
		t.Fatalf("suggestion = %q, %v", suggestion, err)
	}
}

func TestSuggestPrompt_RunsNoToolAndSendsOneRequest(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "s")
	s := f.open(t, "s", cwd, f.fauxModel(t, 0,
		reply("one"), reply("two"), callTool("bash", map[string]any{"command": "touch new.txt"})))
	promptAndWait(t, s, "first")
	promptAndWait(t, s, "second")
	if suggestion, err := s.SuggestPrompt(t.Context()); err != nil || suggestion != "" {
		t.Fatalf("suggestion = %q, %v", suggestion, err)
	}
	if _, err := os.Stat(filepath.Join(cwd, "new.txt")); !os.IsNotExist(err) {
		t.Fatalf("the tool ran: %v", err)
	}
}
