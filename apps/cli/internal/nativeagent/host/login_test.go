package host

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/nativeagent/provider"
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
	return ai.OAuthCredentials{Access: "access-token", Refresh: "refresh-token", Expires: time.Now().Add(time.Hour).UnixMilli()}, nil
}
func (fakeOAuth) RefreshToken(c ai.OAuthCredentials) (ai.OAuthCredentials, error) { return c, nil }
func (fakeOAuth) GetAPIKey(c ai.OAuthCredentials) string                          { return c.Access }

// scriptedLoginUI answers every prompt with answer and records the notices.
type scriptedLoginUI struct {
	answer  string
	mu      sync.Mutex
	notices []provider.LoginNotice
	prompts []provider.LoginPrompt
}

func (u *scriptedLoginUI) Notify(notice provider.LoginNotice) {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.notices = append(u.notices, notice)
}

func (u *scriptedLoginUI) Prompt(_ context.Context, prompt provider.LoginPrompt) (string, error) {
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
	f := newFixture(t, fixtureOptions{})
	ui := &scriptedLoginUI{answer: "good-code"}
	if err := f.host.Providers().Login(t.Context(), "openai-codex", ui); err != nil {
		t.Fatal(err)
	}
	if len(ui.notices) == 0 || ui.notices[0].Kind != provider.NoticeAuthURL || ui.notices[0].URL != "https://auth.example.test/authorize" {
		t.Fatalf("notices = %+v", ui.notices)
	}
	if len(ui.prompts) != 1 || ui.prompts[0].Kind != provider.PromptManualCode {
		t.Fatalf("prompts = %+v", ui.prompts)
	}
	providers, err := f.host.Providers().List(t.Context())
	mustNoErr(t, err)
	for _, provider := range providers {
		if provider.ID == "openai-codex" {
			if !provider.Configured || provider.Type != "oauth" || !provider.OAuth {
				t.Fatalf("openai-codex = %+v", provider)
			}
			return
		}
	}
	t.Fatal("openai-codex is not listed")
}

func TestLoginReportsAFailedSignIn(t *testing.T) {
	withFakeOAuth(t)
	f := newFixture(t, fixtureOptions{})
	if err := f.host.Providers().Login(t.Context(), "openai-codex", &scriptedLoginUI{answer: "wrong"}); err == nil {
		t.Fatal("a bad code signed in")
	}
}

func TestLoginRefusesProvidersWithoutASignIn(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	if f.host.Providers().SupportsLogin("deepseek") {
		t.Fatal("deepseek reports a sign-in")
	}
	if !f.host.Providers().SupportsLogin("openai-codex") {
		t.Fatal("openai-codex reports no sign-in")
	}
	if err := f.host.Providers().Login(t.Context(), "deepseek", &scriptedLoginUI{}); !errors.Is(err, provider.ErrLoginUnsupported) {
		t.Fatalf("deepseek login: %v", err)
	}
}
