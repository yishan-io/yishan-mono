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

func TestBrowserLogin_PersistsTokens(t *testing.T) {
	cfg := &config.Config{ConfigPath: filepath.Join(t.TempDir(), "cloud", "credential.yaml")}
	cfg.API.BaseURL = "https://api.example.test"
	session := account.New(cfg)
	started, err := session.AppStartLogin(context.Background(), account.StartLoginParams{})
	if err != nil {
		t.Fatal(err)
	}
	completeBrowserCallback(t, started.AuthorizationURL, testJWT("user-a"))
	finished, err := session.AppFinishLogin(context.Background())
	if err != nil || !finished.OK {
		t.Fatalf("AppFinishLogin = %+v, %v", finished, err)
	}
	if session.APIToken() != testJWT("user-a") {
		t.Fatal("login did not persist its token")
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
