package session

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Pi-in-Go/PiG/agent"
	"github.com/Pi-in-Go/PiG/ai"
)

// minSuggestionTurns is how many prompts the user sent before a suggestion is
// worth a request: earlier there is too little to go on.
const minSuggestionTurns = 2

// The limits of a suggestion the composer can show on one line.
const (
	maxSuggestionRunes = 100
	maxSuggestionWords = 12
)

// suggestionRequest asks for the user's next prompt. It comes after the
// conversation, so the provider reads all before it from its cache.
const suggestionRequest = "[Suggestion mode] Do not continue the work and do not call any tool. " +
	"Guess what the user will most likely type next in this chat, and reply with only that text, " +
	"written as the user would write it: one short instruction or question of at most twelve words, " +
	"in the language the user writes in. If nothing is clearly next, reply with nothing."

// agentVoice are openings of a reply that speaks as the agent, not the user.
var agentVoice = []string{
	"i'll", "i will", "i've", "i have", "let me", "here's", "here is", "sure", "okay, i",
	"我来", "我会", "我已", "让我", "好的，我",
}

// SuggestPrompt guesses what the user will say next, after a turn ended. It
// runs on a copy in memory with the session's own system prompt, tools,
// model and cache key, as a side question does: the session never learns
// about it. It returns "" without an error when a suggestion is not worth
// asking for (early in the chat, after a failed or stopped turn, while a turn
// runs) or the answer is not one the user would type. No tool runs.
func (s *Session) SuggestPrompt(ctx context.Context) (string, error) {
	if err := s.checkOpen(); err != nil {
		return "", err
	}
	if s.inner.IsStreaming() || !worthSuggesting(s.inner.Messages()) {
		return "", nil
	}
	model := s.inner.Model()
	if model == nil {
		return "", agent.ErrNoModelSelected
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	defer context.AfterFunc(s.runCtx, cancel)()

	side := agent.AgentContext{Messages: s.sideMessages(), Tools: s.inner.Tools()}
	config := s.sideConfig(model)
	config.BeforeToolCall, config.FinishTurn = refuseEveryTool, endAfterOneRequest
	var messages []agent.AgentMessage
	err := guard("prompt suggestion", func() (err error) {
		messages, err = agent.RunAgentLoop(
			ctx, sidePrompts(model, nil, suggestionRequest), side, config, ignoreEvents, s.streamSide)
		return err
	})
	logSideUsage("prompt suggestion", model, messages)
	if s.runCtx.Err() != nil {
		return "", ErrSessionClosed
	}
	if ctx.Err() != nil {
		return "", context.Cause(ctx)
	}
	if err != nil {
		return "", fmt.Errorf("suggest a prompt: %w", err)
	}
	answer, err := sideAnswer(messages)
	if err != nil {
		return "", nil //nolint:nilerr // no answer is no suggestion
	}
	return cleanSuggestion(answer), nil
}

// worthSuggesting reports whether the conversation is far enough along, and
// its last turn ended with an answer, not an error or a stop.
func worthSuggesting(messages []agent.AgentMessage) bool {
	prompts := 0
	for _, message := range messages {
		if message.User != nil {
			prompts++
		}
	}
	if prompts < minSuggestionTurns || len(messages) == 0 {
		return false
	}
	last := messages[len(messages)-1].Assistant
	return last != nil && last.StopReason != ai.StopReasonError && last.StopReason != ai.StopReasonAborted
}

func ignoreEvents(agent.AgentEvent) error { return nil }

// endAfterOneRequest ends the run after its first answer, also one that
// called a tool.
func endAfterOneRequest(context.Context, agent.AgentTurnContext) (*agent.AgentTurnDecision, error) {
	return &agent.AgentTurnDecision{Action: agent.AgentTurnEnd}, nil
}

func refuseEveryTool(context.Context, agent.BeforeToolCallContext) *agent.BeforeToolCallResult {
	return &agent.BeforeToolCallResult{Block: true, Reason: "No tool runs while suggesting a prompt."}
}

// cleanSuggestion returns the answer as a suggestion, or "" when it is not
// one: long, more than one sentence, formatted, or in the agent's voice.
func cleanSuggestion(answer string) string {
	text := strings.Trim(strings.TrimSpace(answer), "\"'“”「」")
	text = strings.TrimSpace(text)
	switch {
	case text == "", strings.ContainsAny(text, "\n`*#|"), strings.HasPrefix(text, "- "), strings.HasPrefix(text, "> "):
		return ""
	case utf8.RuneCountInString(text) > maxSuggestionRunes, len(strings.Fields(text)) > maxSuggestionWords:
		return ""
	case sentences(text) > 1 || speaksAsAgent(text):
		return ""
	}
	return text
}

// sentences counts the sentences of text by their ends; a last one without an
// end counts too. A period inside a word, as in "v1.2", ends nothing.
func sentences(text string) int {
	runes := []rune(text)
	count, open := 0, false
	for i, r := range runes {
		ends := strings.ContainsRune("。！？", r) ||
			strings.ContainsRune(".!?", r) && (i == len(runes)-1 || runes[i+1] == ' ')
		switch {
		case ends && open:
			count, open = count+1, false
		case !ends && r != ' ':
			open = true
		}
	}
	if open {
		count++
	}
	return count
}

func speaksAsAgent(text string) bool {
	lower := strings.ToLower(text)
	for _, opening := range agentVoice {
		if strings.HasPrefix(lower, opening) {
			return true
		}
	}
	return false
}
