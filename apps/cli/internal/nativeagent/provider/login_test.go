package provider

import (
	"context"
	"errors"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"
)

// fakeOAuth stands in for a provider's OAuth flow: it shows a URL and waits
// for a pasted code, like a browser sign-in whose callback never arrives.
type fakeOAuth struct{}

func (fakeOAuth) ID() string               { return "openai-codex" }
func (fakeOAuth) Name() string             { return "Fake" }
func (fakeOAuth) UsesCallbackServer() bool { return false }
func (f fakeOAuth) Login(callbacks ai.OAuthLoginCallbacks) (ai.OAuthCredentials, error) {
	return f.LoginContext(context.Background(), callbacks)
}

func (fakeOAuth) LoginContext(_ context.Context, callbacks ai.OAuthLoginCallbacks) (ai.OAuthCredentials, error) {
	callbacks.OnAuth(ai.OAuthAuthInfo{URL: "https://auth.example.test/authorize", Instructions: "sign in"})
	code, err := callbacks.OnManualCodeInput()
	if err != nil {
		return ai.OAuthCredentials{}, err
	}
	if code != "good-code" {
		return ai.OAuthCredentials{}, errors.New("bad code")
	}
	return ai.OAuthCredentials{
		Access:  "access-token",
		Refresh: "refresh-token",
		Expires: time.Now().Add(time.Hour).UnixMilli(),
	}, nil
}
func (fakeOAuth) RefreshToken(c ai.OAuthCredentials) (ai.OAuthCredentials, error) { return c, nil }
func (fakeOAuth) GetAPIKey(c ai.OAuthCredentials) string                          { return c.Access }

// scriptedLoginUI answers every prompt with answer and records the notices.
type scriptedLoginUI struct {
	answer  string
	mu      sync.Mutex
	notices []LoginNotice
	prompts []LoginPrompt
}

func (u *scriptedLoginUI) Notify(notice LoginNotice) {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.notices = append(u.notices, notice)
}

func (u *scriptedLoginUI) Prompt(_ context.Context, prompt LoginPrompt) (string, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.prompts = append(u.prompts, prompt)
	return u.answer, nil
}

// withFakeOAuth replaces openai-codex's sign-in; the host must be created after.
func withFakeOAuth(t *testing.T) {
	t.Helper()
	ai.RegisterOAuthProvider("openai-codex", fakeOAuth{})
	t.Cleanup(ai.ResetOAuthProviders)
}

func TestLoginStoresTheOAuthCredential(t *testing.T) {
	withFakeOAuth(t)
	service := newService(t)
	ui := &scriptedLoginUI{answer: "good-code"}
	if err := service.Login(t.Context(), "openai-codex", ui); err != nil {
		t.Fatal(err)
	}
	if len(ui.notices) == 0 || ui.notices[0].Kind != NoticeAuthURL ||
		ui.notices[0].URL != "https://auth.example.test/authorize" {
		t.Fatalf("notices = %+v", ui.notices)
	}
	if len(ui.prompts) != 1 || ui.prompts[0].Kind != PromptManualCode {
		t.Fatalf("prompts = %+v", ui.prompts)
	}
	providers, err := service.List(t.Context())
	mustNoErr(t, err)
	for _, listed := range providers {
		if listed.ID == "openai-codex" {
			if !listed.Configured || listed.Type != "oauth" || !listed.OAuth {
				t.Fatalf("openai-codex = %+v", listed)
			}
			return
		}
	}
	t.Fatal("openai-codex is not listed")
}

func TestLoginReportsAFailedSignIn(t *testing.T) {
	withFakeOAuth(t)
	service := newService(t)
	if err := service.Login(t.Context(), "openai-codex", &scriptedLoginUI{answer: "wrong"}); err == nil {
		t.Fatal("a bad code signed in")
	}
}

func TestLoginRefusesProvidersWithoutASignIn(t *testing.T) {
	service := newService(t)
	if service.SupportsLogin("deepseek") {
		t.Fatal("deepseek reports a sign-in")
	}
	if !service.SupportsLogin("openai-codex") {
		t.Fatal("openai-codex reports no sign-in")
	}
	if err := service.Login(t.Context(), "deepseek", &scriptedLoginUI{}); !errors.Is(err, ErrLoginUnsupported) {
		t.Fatalf("deepseek login: %v", err)
	}
}

// newService creates a provider service over a temp agent home; a test that
// replaces a sign-in calls withFakeOAuth first.
func newService(t *testing.T) *Service {
	t.Helper()
	t.Setenv("PIG_HOME", filepath.Join(t.TempDir(), "pighome"))
	service, err := New(t.Context(), Options{AgentDir: t.TempDir()})
	mustNoErr(t, err)
	t.Cleanup(service.Close)
	return service
}

func mustNoErr(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
