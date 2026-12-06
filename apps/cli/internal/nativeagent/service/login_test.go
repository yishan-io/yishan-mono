package service

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/rpc"
)

// codeOAuth shows a URL, then waits for a pasted code; "good" signs in.
type codeOAuth struct{}

func (codeOAuth) ID() string               { return "openai-codex" }
func (codeOAuth) Name() string             { return "Fake" }
func (codeOAuth) UsesCallbackServer() bool { return false }
func (codeOAuth) IsSubscription() bool     { return true }
func (o codeOAuth) Login(callbacks ai.OAuthLoginCallbacks) (ai.OAuthCredentials, error) {
	return o.LoginContext(context.Background(), callbacks)
}

func (codeOAuth) LoginContext(ctx context.Context, callbacks ai.OAuthLoginCallbacks) (ai.OAuthCredentials, error) {
	callbacks.OnAuth(ai.OAuthAuthInfo{URL: "https://auth.example.test/authorize"})
	code, err := callbacks.OnManualCodeInputContext(ctx)
	if err != nil {
		return ai.OAuthCredentials{}, err
	}
	if code != "good" {
		return ai.OAuthCredentials{}, errors.New("bad code")
	}
	return ai.OAuthCredentials{Access: "a", Refresh: "r", Expires: time.Now().Add(time.Hour).UnixMilli()}, nil
}
func (codeOAuth) RefreshToken(c ai.OAuthCredentials) (ai.OAuthCredentials, error) { return c, nil }
func (codeOAuth) GetAPIKey(c ai.OAuthCredentials) string                          { return c.Access }

// loginEvent is one decoded agent.login.event payload.
type loginEvent struct {
	LoginID   string `json:"loginId"`
	McpServer string `json:"mcpServer"`
	Event     struct {
		Type     string `json:"type"`
		PromptID string `json:"promptId"`
		Kind     string `json:"kind"`
		URL      string `json:"url"`
		Reason   string `json:"reason"`
	} `json:"event"`
}

// fakeLoginConnection records sign-in events and can be closed.
type fakeLoginConnection struct {
	events chan loginEvent
	mu     sync.Mutex
	hooks  []func()
}

func newFakeLoginConnection() *fakeLoginConnection {
	return &fakeLoginConnection{events: make(chan loginEvent, 16)}
}

func (c *fakeLoginConnection) Notify(method string, params any) error {
	payload := params.(map[string]any)
	if method != rpc.MethodFrontendEventsStream || payload["topic"] != AgentLoginEventTopic {
		return errors.New("unexpected notification")
	}
	raw, err := json.Marshal(payload["payload"])
	if err != nil {
		return err
	}
	var event loginEvent
	if err := json.Unmarshal(raw, &event); err != nil {
		return err
	}
	c.events <- event
	return nil
}

func (c *fakeLoginConnection) AddCloseHook(hook func()) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.hooks = append(c.hooks, hook)
}

func (c *fakeLoginConnection) close() {
	c.mu.Lock()
	hooks := c.hooks
	c.mu.Unlock()
	for _, hook := range hooks {
		hook()
	}
}

func (c *fakeLoginConnection) next(t *testing.T, eventType string) loginEvent {
	t.Helper()
	select {
	case event := <-c.events:
		if event.Event.Type != eventType {
			t.Fatalf("event = %+v, want %s", event.Event, eventType)
		}
		return event
	case <-time.After(5 * time.Second):
		t.Fatalf("no %s event", eventType)
		return loginEvent{}
	}
}

// startCodeLogin starts a fake openai-codex sign-in and reads it to its prompt.
func startCodeLogin(t *testing.T) (*fixture, *fakeLoginConnection, string, string) {
	t.Helper()
	ai.RegisterOAuthProvider("openai-codex", codeOAuth{})
	t.Cleanup(ai.ResetOAuthProviders)
	f := newFixture(t)
	conn := newFakeLoginConnection()
	result, err := f.service.startLogin(conn, "openai-codex")
	if err != nil {
		t.Fatal(err)
	}
	if url := conn.next(t, "auth_url").Event.URL; url != "https://auth.example.test/authorize" {
		t.Fatalf("url = %s", url)
	}
	prompt := conn.next(t, "prompt")
	if prompt.Event.Kind != "manual_code" || prompt.LoginID != result.LoginID {
		t.Fatalf("prompt = %+v", prompt)
	}
	return f, conn, result.LoginID, prompt.Event.PromptID
}

func TestLoginRelaysTheSignInAndStoresTheCredential(t *testing.T) {
	f, conn, loginID, promptID := startCodeLogin(t)
	if _, err := f.service.RespondLogin(
		t.Context(),
		AgentSessionRespondLoginParams{LoginID: loginID, PromptID: promptID, Value: "good"},
	); err != nil {
		t.Fatal(err)
	}
	conn.next(t, "done")
	providers, err := f.service.ListProviders(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, provider := range providers.Providers {
		if provider.Provider == "openai-codex" &&
			(!provider.Configured || provider.Type != "oauth" || !provider.OAuth || !provider.Subscription) {
			t.Fatalf("openai-codex = %+v", provider)
		}
	}
	if _, err := f.service.RespondLogin(
		t.Context(),
		AgentSessionRespondLoginParams{LoginID: loginID, PromptID: promptID},
	); reasonOf(
		t,
		err,
	) != ReasonLoginNotFound {
		t.Fatalf("answer after the end: %v", err)
	}
}

func TestLoginEndsCancelledWhenTheUserCancels(t *testing.T) {
	f, conn, loginID, _ := startCodeLogin(t)
	if _, err := f.service.CancelLogin(t.Context(), AgentSessionCancelLoginParams{LoginID: loginID}); err != nil {
		t.Fatal(err)
	}
	conn.next(t, "prompt_end")
	if reason := conn.next(t, "failed").Event.Reason; reason != "cancelled" {
		t.Fatalf("reason = %s", reason)
	}
}

func TestLoginEndsWhenItsConnectionCloses(t *testing.T) {
	_, conn, _, _ := startCodeLogin(t)
	conn.close()
	conn.next(t, "prompt_end")
	if reason := conn.next(t, "failed").Event.Reason; reason != "cancelled" {
		t.Fatalf("reason = %s", reason)
	}
}

func TestLoginAllowsOneSignInPerProviderAndRefusesOthers(t *testing.T) {
	f, conn, loginID, promptID := startCodeLogin(t)
	if _, err := f.service.startLogin(
		newFakeLoginConnection(),
		"openai-codex",
	); reasonOf(
		t,
		err,
	) != ReasonLoginInProgress {
		t.Fatalf("second sign-in: %v", err)
	}
	if _, err := f.service.startLogin(
		newFakeLoginConnection(),
		"deepseek",
	); reasonOf(
		t,
		err,
	) != ReasonLoginUnsupported {
		t.Fatalf("deepseek: %v", err)
	}
	if _, err := f.service.RespondLogin(
		t.Context(),
		AgentSessionRespondLoginParams{LoginID: loginID, PromptID: promptID, Value: "bad"},
	); err != nil {
		t.Fatal(err)
	}
	if reason := conn.next(t, "failed").Event.Reason; reason != "failed" {
		t.Fatalf("reason = %s", reason)
	}
}
