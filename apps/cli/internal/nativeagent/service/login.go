package service

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/rpc"
)

// loginTimeout bounds one sign-in; it matches the device-code lifetime.
const loginTimeout = 15 * time.Minute

var (
	errLoginCancelled = errors.New("sign-in cancelled")
	errLoginTimeout   = errors.New("sign-in timed out")
)

// loginRegistry holds the running sign-ins, at most one per target. A
// connection that starts a sign-in to a target again replaces its own: the
// earlier one is cancelled, as a view that starts over no longer shows it.
type loginRegistry struct {
	mu       sync.Mutex
	byID     map[string]*loginFlow
	byTarget map[string]string
}

func newLoginRegistry() *loginRegistry {
	return &loginRegistry{byID: map[string]*loginFlow{}, byTarget: map[string]string{}}
}

func (r *loginRegistry) add(flow *loginFlow) bool {
	r.mu.Lock()
	var replaced *loginFlow
	if id, running := r.byTarget[flow.target.key()]; running {
		replaced = r.byID[id]
		if replaced == nil || replaced.sink != flow.sink {
			r.mu.Unlock()
			return false
		}
		delete(r.byID, id)
	}
	r.byID[flow.id], r.byTarget[flow.target.key()] = flow, flow.id
	r.mu.Unlock()
	if replaced != nil {
		replaced.cancel(errLoginCancelled)
	}
	return true
}

func (r *loginRegistry) remove(flow *loginFlow) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.byID, flow.id)
	if r.byTarget[flow.target.key()] == flow.id {
		delete(r.byTarget, flow.target.key())
	}
}

func (r *loginRegistry) get(id string) *loginFlow {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.byID[id]
}

// cancelAll cancels every running sign-in, for shutdown.
func (r *loginRegistry) cancelAll() {
	r.mu.Lock()
	flows := make([]*loginFlow, 0, len(r.byID))
	for _, flow := range r.byID {
		flows = append(flows, flow)
	}
	r.mu.Unlock()
	for _, flow := range flows {
		flow.cancel(errLoginCancelled)
	}
}

// loginConnection is where a sign-in reports; *rpc.Connection is one.
type loginConnection interface {
	eventSink
	AddCloseHook(hook func())
}

// Login starts a provider's subscription sign-in for the calling connection
// and returns at once; the sign-in reports through agent.login.event.
func (s *Service) Login(
	_ context.Context,
	connection *rpc.Connection,
	req AgentSessionLoginParams,
) (AgentSessionLoginResult, error) {
	if connection == nil {
		return AgentSessionLoginResult{}, invalidParams("a sign-in needs a connection")
	}
	return s.startLogin(connection, req.Provider)
}

func (s *Service) startLogin(connection loginConnection, providerID string) (AgentSessionLoginResult, error) {
	providerID = strings.TrimSpace(providerID)
	if providerID == "" {
		return AgentSessionLoginResult{}, invalidParams("provider is required")
	}
	if !s.deps.Agent.Providers().SupportsLogin(providerID) {
		return AgentSessionLoginResult{}, NewAgentSessionError(
			rpc.CodeInvalidParams,
			ReasonLoginUnsupported,
			"no subscription sign-in for "+providerID,
		)
	}
	return s.beginLogin(connection, loginTarget{
		provider: providerID,
		run: func(ctx context.Context, ui provider.LoginUI) error {
			return s.deps.Agent.Providers().Login(ctx, providerID, ui)
		},
	})
}

// beginLogin starts a sign-in to target for the connection and returns at
// once; the sign-in reports through agent.login.event.
func (s *Service) beginLogin(connection loginConnection, target loginTarget) (AgentSessionLoginResult, error) {
	ctx, cancel := context.WithCancelCause(context.Background())
	ctx, stopTimer := context.WithTimeoutCause(ctx, loginTimeout, errLoginTimeout)
	flow := &loginFlow{
		id:      uuid.NewString(),
		target:  target,
		sink:    connection,
		cancel:  cancel,
		prompts: map[string]chan loginAnswer{},
	}
	if !s.logins.add(flow) {
		stopTimer()
		cancel(nil)
		return AgentSessionLoginResult{}, NewAgentSessionError(
			rpc.CodeSessionExists,
			ReasonLoginInProgress,
			"a sign-in to "+target.name()+" is already running",
		)
	}
	connection.AddCloseHook(func() { flow.cancel(errLoginCancelled) })
	go func() {
		defer stopTimer()
		s.runLogin(ctx, flow)
	}()
	return AgentSessionLoginResult{LoginID: flow.id}, nil
}

// runLogin runs one sign-in to its end and reports how it ended.
func (s *Service) runLogin(ctx context.Context, flow *loginFlow) {
	err := flow.target.run(ctx, flow)
	s.logins.remove(flow)
	defer flow.cancel(nil)
	if err == nil {
		flow.finish(LoginDoneEvent{})
		return
	}
	reason := "failed"
	switch cause := context.Cause(ctx); {
	case errors.Is(cause, errLoginCancelled):
		reason = "cancelled"
	case errors.Is(cause, errLoginTimeout):
		reason = "timeout"
	}
	log.Debug().Err(err).Str("target", flow.target.name()).Str("reason", reason).Msg("Yishan agent: sign-in ended")
	flow.finish(LoginFailedEvent{Reason: reason, Message: err.Error()})
}

// RespondLogin answers one prompt of a running sign-in.
func (s *Service) RespondLogin(_ context.Context, req AgentSessionRespondLoginParams) (AgentSessionEmptyResult, error) {
	flow := s.logins.get(req.LoginID)
	if flow == nil || !flow.answer(req.PromptID, loginAnswer{value: req.Value, cancelled: req.Cancelled}) {
		return AgentSessionEmptyResult{}, NewAgentSessionError(
			rpc.CodeNotFound,
			ReasonLoginNotFound,
			"no such sign-in prompt",
		)
	}
	return AgentSessionEmptyResult{}, nil
}

// CancelLogin cancels a running sign-in; it then reports failed/cancelled.
func (s *Service) CancelLogin(_ context.Context, req AgentSessionCancelLoginParams) (AgentSessionEmptyResult, error) {
	flow := s.logins.get(req.LoginID)
	if flow == nil {
		return AgentSessionEmptyResult{}, NewAgentSessionError(rpc.CodeNotFound, ReasonLoginNotFound, "no such sign-in")
	}
	flow.cancel(errLoginCancelled)
	return AgentSessionEmptyResult{}, nil
}

// loginTarget is what a sign-in signs in to: a provider or an MCP server.
type loginTarget struct {
	provider, mcpServer string
	// run signs in, asking the user through ui.
	run func(ctx context.Context, ui provider.LoginUI) error
}

// key tells targets apart in the registry: a provider and an MCP server may
// share a name.
func (t loginTarget) key() string {
	if t.mcpServer != "" {
		return "mcp:" + t.mcpServer
	}
	return t.provider
}

func (t loginTarget) name() string {
	if t.mcpServer != "" {
		return "MCP server " + t.mcpServer
	}
	return t.provider
}

// loginFlow is one running sign-in; it is the host's LoginUI.
type loginFlow struct {
	id     string
	target loginTarget
	sink   eventSink
	cancel context.CancelCauseFunc

	mu      sync.Mutex
	prompts map[string]chan loginAnswer
}

type loginAnswer struct {
	value     string
	cancelled bool
}

var _ provider.LoginUI = (*loginFlow)(nil)

// Notify relays a notice to the connection.
func (f *loginFlow) Notify(notice provider.LoginNotice) { f.emit(toWireLoginNotice(notice)) }

// Prompt asks the connection and waits for the answer or ctx's end; a prompt
// that ends unanswered is withdrawn with prompt_end.
func (f *loginFlow) Prompt(ctx context.Context, prompt provider.LoginPrompt) (string, error) {
	id := uuid.NewString()
	answers := make(chan loginAnswer, 1)
	f.mu.Lock()
	f.prompts[id] = answers
	f.mu.Unlock()
	f.emit(toWireLoginPrompt(id, prompt))
	select {
	case answer := <-answers:
		if answer.cancelled {
			f.cancel(errLoginCancelled)
			return "", errLoginCancelled
		}
		return answer.value, nil
	case <-ctx.Done():
		f.withdraw(id)
		return "", context.Cause(ctx)
	}
}

// take removes a waiting prompt to answer it and returns its answer channel;
// nil when it was already answered or withdrawn.
func (f *loginFlow) take(promptID string) chan loginAnswer {
	f.mu.Lock()
	defer f.mu.Unlock()
	answers, ok := f.prompts[promptID]
	if !ok {
		return nil
	}
	delete(f.prompts, promptID)
	return answers
}

// withdraw ends a prompt nobody answered. Removing it and reporting
// prompt_end happen under one lock, as does finish, so every prompt_end
// reaches the connection before the sign-in's last event.
func (f *loginFlow) withdraw(promptID string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := f.prompts[promptID]; ok {
		delete(f.prompts, promptID)
		f.emit(LoginPromptEndEvent{PromptID: promptID})
	}
}

// finish withdraws every prompt still waiting (the SDK may return before an
// abandoned prompt does), then reports how the sign-in ended.
func (f *loginFlow) finish(last LoginEvent) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for id := range f.prompts {
		delete(f.prompts, id)
		f.emit(LoginPromptEndEvent{PromptID: id})
	}
	f.emit(last)
}

// answer delivers an answer to a waiting prompt; false when none waits.
func (f *loginFlow) answer(promptID string, answer loginAnswer) bool {
	answers := f.take(promptID)
	if answers != nil {
		answers <- answer
	}
	return answers != nil
}

func (f *loginFlow) emit(event LoginEvent) {
	payload := LoginEventEnvelope{
		LoginID: f.id, Provider: f.target.provider, McpServer: f.target.mcpServer, Event: event,
	}
	if err := f.sink.Notify(
		rpc.MethodFrontendEventsStream,
		map[string]any{"topic": AgentLoginEventTopic, "payload": payload},
	); err != nil {
		log.Debug().Err(err).Str("login", f.id).Msg("Yishan agent: sign-in event not delivered")
	}
}
