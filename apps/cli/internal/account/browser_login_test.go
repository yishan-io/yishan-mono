package account_test

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/url"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/platform/config"
)

func testJWT(sub string) string {
	payload := base64.RawURLEncoding.EncodeToString([]byte(`{"sub":"` + sub + `"}`))
	return "header." + payload + ".signature"
}

// completeBrowserCallback plays the API's redirect to the local callback server.
func completeBrowserCallback(t *testing.T, authorizationURL string, accessToken string) {
	t.Helper()
	authURL, err := url.Parse(authorizationURL)
	if err != nil {
		t.Fatal(err)
	}
	callbackURL, err := url.Parse(authURL.Query().Get("redirect_uri"))
	if err != nil {
		t.Fatal(err)
	}
	query := callbackURL.Query()
	query.Set("state", authURL.Query().Get("state"))
	query.Set("accessToken", accessToken)
	query.Set("refreshToken", "refresh")
	callbackURL.RawQuery = query.Encode()
	response, err := http.Get(callbackURL.String())
	if err != nil {
		t.Fatal(err)
	}
	_ = response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("callback status = %d", response.StatusCode)
	}
}

func loginAs(t *testing.T, session *account.Session, user string) bool {
	t.Helper()
	started, err := session.AppStartLogin(context.Background(), account.StartLoginParams{})
	if err != nil {
		t.Fatal(err)
	}
	completeBrowserCallback(t, started.AuthorizationURL, testJWT(user))
	finished, err := session.AppFinishLogin(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if session.APIToken() != testJWT(user) {
		t.Fatalf("login as %s did not persist its token", user)
	}
	return finished.AccountChanged
}

func newLoginSession(t *testing.T, dataUserID string) *account.Session {
	t.Helper()
	cfg := &config.Config{ConfigPath: filepath.Join(t.TempDir(), "credential.yaml"), UserID: dataUserID}
	cfg.API.BaseURL = "https://api.example.test"
	session := account.New(cfg)
	session.SetDataAccount(dataUserID)
	return session
}

func TestBrowserLogin_RestartOnlyWhenDataAccountChanges(t *testing.T) {
	session := newLoginSession(t, "user-a")

	if loginAs(t, session, "user-a") {
		t.Fatal("re-login as the data account must not require a restart")
	}
	if err := session.ClearAuthState(); err != nil {
		t.Fatal(err)
	}
	if loginAs(t, session, "user-a") {
		t.Fatal("logout then login as the same account must not require a restart")
	}
	if !loginAs(t, session, "user-b") {
		t.Fatal("login as another account must require a restart")
	}
	if !loginAs(t, session, "user-b") {
		t.Fatal("until the daemon restarts, its data still belongs to user-a")
	}
}

func TestBrowserLogin_FirstLoginFromProfileRootRequiresRestart(t *testing.T) {
	if !loginAs(t, newLoginSession(t, ""), "user-a") {
		t.Fatal("a daemon booted without an account must restart to open the account data dir")
	}
}

func TestBrowserLogin_FinishWithoutStartFails(t *testing.T) {
	session := account.New(&config.Config{ConfigPath: filepath.Join(t.TempDir(), "credential.yaml")})
	if _, err := session.AppFinishLogin(context.Background()); err == nil {
		t.Fatal("expected an error without a started login")
	}
}

func TestBrowserLogin_RejectsUnknownProvider(t *testing.T) {
	session := account.New(&config.Config{})
	if _, err := session.AppStartLogin(context.Background(), account.StartLoginParams{Provider: "gitlab"}); err == nil {
		t.Fatal("expected unsupported provider error")
	}
}
