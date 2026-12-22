package session

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Pi-in-Go/PiG/agent"
	"github.com/Pi-in-Go/PiG/ai"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/prompt"
)

// ErrNoSideAnswer reports a side question the model ended without any text.
var ErrNoSideAnswer = errors.New("the model gave no answer")

// SideExchange is an earlier side question and its answer.
type SideExchange struct{ Question, Answer string }

// SideQuestion asks the model about the conversation as it is now, also while
// a turn runs, and returns its answer. It runs on a copy in memory, with the
// session's own system prompt, tools, model and cache key: the session's
// messages and transcript never learn about it, and it emits no session event.
// The model may read and search, but a call to any other tool is refused.
// onText gets the text of the message being written, from its start, each time
// it grows; a message after a tool call starts over. Ending ctx, or stopping
// the session, ends the question.
func (s *Session) SideQuestion(
	ctx context.Context, question string, earlier []SideExchange, onText func(string),
) (string, error) {
	if err := s.checkOpen(); err != nil {
		return "", err
	}
	model := s.inner.Model()
	if model == nil {
		return "", agent.ErrNoModelSelected
	}
	tools, err := withSearchTools(s.inner.Tools(), s.services.CWD())
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	defer context.AfterFunc(s.runCtx, cancel)()

	side := agent.AgentContext{Messages: s.sideMessages(), Tools: tools}
	prompts := sidePrompts(model, earlier, sideRules(tools)+"\n\n"+question)
	var messages []agent.AgentMessage
	err = guard("side question", func() (err error) {
		messages, err = agent.RunAgentLoop(
			ctx, prompts, side, s.sideConfig(model), reportText(onText), s.streamSide)
		return err
	})
	logSideUsage("side question", model, messages)
	if s.runCtx.Err() != nil {
		return "", ErrSessionClosed
	}
	if ctx.Err() != nil {
		return "", context.Cause(ctx)
	}
	if err != nil {
		return "", fmt.Errorf("answer side question: %w", err)
	}
	return sideAnswer(messages)
}

// sideMessages copies the model's view of the conversation, compactions
// included, up to its last complete point. As in the session's own requests,
// one system message at the start holds the whole prompt and tool list, so
// the copy starts with the text the provider has in its cache.
func (s *Session) sideMessages() []agent.AgentMessage {
	messages := completeMessages(s.inner.Messages())
	var systems []ai.Message
	copied := make([]agent.AgentMessage, 1, len(messages)+1)
	for _, message := range messages {
		if message.System != nil {
			systems = append(systems, *message.System)
		} else {
			copied = append(copied, message)
		}
	}
	system := ai.GetCurrentSystemMessage(systems)
	if system == nil {
		system = &ai.SystemMessage{}
	}
	system.Content, system.Sections = ai.SystemText(s.currentPrompt()), nil
	copied[0] = agent.AgentMessage{System: system}
	return copied
}

// currentPrompt is the system prompt of the session's last turn. Before the
// first turn since the session was opened it is rendered here, without the
// sections that extensions add when a turn starts.
func (s *Session) currentPrompt() string {
	if rendered := s.systemPrompt.Load(); rendered != nil {
		return *rendered
	}
	in := prompt.FromOptions(*s.inner.GetSystemPromptOptions())
	in.Role = promptRole(s.child)
	return prompt.Render(in)
}

// completeMessages cuts messages before an assistant message at their end
// whose tool calls still wait for a result, which providers reject.
func completeMessages(messages []agent.AgentMessage) []agent.AgentMessage {
	answered := map[string]bool{}
	for i := len(messages) - 1; i >= 0; i-- {
		message := messages[i]
		switch {
		case message.System != nil:
		case message.ToolResult != nil:
			answered[message.ToolResult.ToolCallID] = true
		case message.Assistant != nil:
			for _, block := range message.Assistant.Content {
				if call, ok := block.(ai.ToolCall); ok && !answered[call.ID] {
					return messages[:i]
				}
			}
			return messages
		default:
			return messages
		}
	}
	return messages
}

// sidePrompts are the item's earlier questions and answers, then question.
func sidePrompts(model *ai.Model, earlier []SideExchange, question string) []agent.AgentMessage {
	now := time.Now().UnixMilli()
	user := func(text string) agent.AgentMessage {
		return agent.AgentMessage{User: &agent.UserMessage{
			Role: agent.RoleUser, Content: ai.UserText(text), Timestamp: now,
		}}
	}
	var prompts []agent.AgentMessage
	for _, exchange := range earlier {
		prompts = append(prompts, user(exchange.Question), agent.AgentMessage{Assistant: &agent.AssistantMessage{
			Role: agent.RoleAssistant, Content: []ai.AssistantContentBlock{ai.TextContent{Text: exchange.Answer}},
			API: model.ProviderMeta.API, Provider: model.ProviderMeta.ProviderID, ModelID: model.ID,
			StopReason: ai.StopReasonStop, Timestamp: now,
		}})
	}
	return append(prompts, user(question))
}

// sideConfig sends requests as the session does, so the provider finds the
// conversation in its prompt cache, and lets only read and search tools run.
func (s *Session) sideConfig(model *ai.Model) agent.AgentLoopConfig {
	main := s.inner.Agent()
	return agent.AgentLoopConfig{
		Model: model,
		StreamOptions: ai.StreamOptions{
			Thinking:              main.ThinkingLevel().ReasoningOption(),
			ThinkingBudgets:       main.ThinkingBudgets(),
			SessionID:             main.SessionID(),
			Transport:             main.Transport(),
			MaxRetryDelayMs:       main.MaxRetryDelayMs(),
			OnResponse:            main.OnResponse(),
			OnProviderStreamEvent: main.OnProviderStreamEvent(),
			Headers:               ai.ProviderHeadersFromStrings(model.ProviderMeta.Headers),
		},
		TransformLLMMessages: main.TransformLLMMessagesHook(),
		PrepareToolResult:    main.PrepareToolResultHook(),
		BeforeToolCall:       refuseUnlessSideTool,
	}
}

// streamSide sends one request through the shared model runtime. The session's
// own stream function would also make its cache warmer follow the copy.
func (s *Session) streamSide(
	ctx context.Context, model *ai.Model, transcript ai.TranscriptContext, options ai.StreamOptions,
) (*ai.AssistantMessageEventStream, error) {
	return s.deps.Models.StreamSimple(ctx, model, transcript.FrozenContext(), options), nil
}

// logSideUsage tells what each request of a side run, named what, read from
// the provider's prompt cache: a side run is in no session's usage.
func logSideUsage(what string, model *ai.Model, messages []agent.AgentMessage) {
	for _, message := range messages {
		if message.Assistant == nil || message.Assistant.Usage == nil { // an earlier exchange has none
			continue
		}
		usage := message.Assistant.Usage
		log.Debug().Str("provider", model.ProviderMeta.ProviderID).Str("model", model.ID).
			Int("input", usage.Input).Int("cacheRead", usage.CacheRead).Int("cacheWrite", usage.CacheWrite).
			Int("output", usage.Output).Msg(what + ": request usage")
	}
}

func reportText(onText func(string)) agent.AgentEventSink {
	return func(event agent.AgentEvent) error {
		update, ok := event.(agent.MessageUpdateEvent)
		if !ok || onText == nil {
			return nil
		}
		if _, isText := update.AssistantMessageEvent.(ai.TextDeltaEvent); isText {
			onText(messageText(update.Message))
		}
		return nil
	}
}

func messageText(message agent.AgentMessage) string {
	converted, ok := conversation.ConvertMessage(message)
	if !ok {
		return ""
	}
	return conversation.TextOf(&converted)
}

// sideAnswer is the text of the run's last message, or why there is none.
func sideAnswer(messages []agent.AgentMessage) (string, error) {
	if len(messages) == 0 || messages[len(messages)-1].Assistant == nil {
		return "", ErrNoSideAnswer
	}
	last := messages[len(messages)-1]
	if last.Assistant.StopReason == ai.StopReasonError || last.Assistant.StopReason == ai.StopReasonAborted {
		return "", fmt.Errorf("%w: %s", ErrNoSideAnswer, last.Assistant.ErrorMessage)
	}
	text := messageText(last)
	if text == "" {
		return "", ErrNoSideAnswer
	}
	return text, nil
}
