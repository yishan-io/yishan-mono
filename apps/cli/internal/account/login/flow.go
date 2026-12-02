// Package login implements the OAuth browser flow for the CLI login command.
// It is extracted from cmd/login.go so it can be tested independently of cobra.
package login

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os/exec"
	"runtime"
	"sync"
	"time"
)

// FlowConfig holds the parameters needed to start a browser-based OAuth flow.
type FlowConfig struct {
	// BaseURL is the api-service base URL, e.g. "https://api.yishan.io".
	BaseURL string
	// Provider is "google" or "github".
	Provider string
}

// FlowResult contains the tokens returned by a successful OAuth flow.
type FlowResult struct {
	State                 string
	AccessToken           string
	AccessTokenExpiresAt  string
	RefreshToken          string
	RefreshTokenExpiresAt string
}

const loginTimeout = 2 * time.Minute

type callbackResult struct {
	result FlowResult
	err    error
}

// Pending is a started browser login: its callback server is listening and
// AuthorizationURL is ready to open. Call Wait for the tokens and Close when done.
type Pending struct {
	AuthorizationURL string

	state     string
	server    *http.Server
	resultCh  chan callbackResult
	closeOnce sync.Once
}

// Start opens the local callback server and builds the OAuth authorization URL.
// It does not open a browser.
func Start(cfg FlowConfig) (*Pending, error) {
	state, err := generateState(24)
	if err != nil {
		return nil, err
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, fmt.Errorf("start callback listener: %w", err)
	}
	callbackURL := fmt.Sprintf("http://%s/callback", listener.Addr().String())
	authorizationURL, err := BuildURL(cfg.BaseURL, cfg.Provider, callbackURL, state)
	if err != nil {
		_ = listener.Close()
		return nil, err
	}

	pending := &Pending{AuthorizationURL: authorizationURL, state: state, resultCh: make(chan callbackResult, 1)}
	mux := http.NewServeMux()
	mux.HandleFunc("/callback", pending.handleCallback)
	pending.server = &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	go func() { _ = pending.server.Serve(listener) }()
	// Bound the server's lifetime even when nobody calls Wait.
	time.AfterFunc(loginTimeout, pending.Close)
	return pending, nil
}

func (p *Pending) handleCallback(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	if callbackErr := query.Get("error"); callbackErr != "" {
		p.deliver(callbackResult{err: fmt.Errorf("oauth callback error: %s", callbackErr)})
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(BuildCallbackHTML(false)))
		return
	}

	fr := FlowResult{
		State:                 query.Get("state"),
		AccessToken:           query.Get("accessToken"),
		AccessTokenExpiresAt:  query.Get("accessTokenExpiresAt"),
		RefreshToken:          query.Get("refreshToken"),
		RefreshTokenExpiresAt: query.Get("refreshTokenExpiresAt"),
	}
	var err error
	if fr.State == "" || fr.AccessToken == "" || fr.RefreshToken == "" {
		err = errors.New("missing auth token fields in callback")
	}
	p.deliver(callbackResult{result: fr, err: err})
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(BuildCallbackHTML(err == nil)))
}

// deliver keeps the first callback; later ones (a reload of the callback page) are dropped.
func (p *Pending) deliver(result callbackResult) {
	select {
	case p.resultCh <- result:
	default:
	}
}

// Wait blocks until the OAuth callback arrives, the login times out, or ctx
// ends, then closes the callback server.
func (p *Pending) Wait(ctx context.Context) (FlowResult, error) {
	defer p.Close()
	select {
	case res := <-p.resultCh:
		if res.err != nil {
			return FlowResult{}, res.err
		}
		if res.result.State != p.state {
			return FlowResult{}, errors.New("oauth state mismatch")
		}
		return res.result, nil
	case <-time.After(loginTimeout):
		return FlowResult{}, errors.New("login timed out waiting for OAuth callback")
	case <-ctx.Done():
		return FlowResult{}, ctx.Err()
	}
}

// Close shuts down the callback server. It is safe to call more than once.
func (p *Pending) Close() {
	p.closeOnce.Do(func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = p.server.Shutdown(shutdownCtx)
	})
}

// RunBrowserFlow runs a complete login for the CLI: it starts the callback
// server, opens the browser, and waits for the tokens.
func RunBrowserFlow(ctx context.Context, cfg FlowConfig) (FlowResult, error) {
	pending, err := Start(cfg)
	if err != nil {
		return FlowResult{}, err
	}
	fmt.Printf("Opening browser for %s login...\n", cfg.Provider)
	if err := OpenBrowser(pending.AuthorizationURL); err != nil {
		fmt.Printf("Could not open browser automatically. Open this URL manually:\n%s\n", pending.AuthorizationURL)
	}
	return pending.Wait(ctx)
}

// BuildURL constructs the OAuth authorization URL for the given provider.
func BuildURL(baseURL, provider, redirectURI, state string) (string, error) {
	parsedBase, err := url.Parse(baseURL)
	if err != nil {
		return "", fmt.Errorf("invalid API base URL %q: %w", baseURL, err)
	}

	parsedBase.Path = fmt.Sprintf("/auth/%s", provider)
	query := parsedBase.Query()
	query.Set("mode", "cli")
	query.Set("redirect_uri", redirectURI)
	query.Set("state", state)
	parsedBase.RawQuery = query.Encode()

	return parsedBase.String(), nil
}

// OpenBrowser opens the given URL in the user's default browser.
func OpenBrowser(targetURL string) error {
	var command string
	var args []string

	switch runtime.GOOS {
	case "darwin":
		command = "open"
		args = []string{targetURL}
	case "linux":
		command = "xdg-open"
		args = []string{targetURL}
	case "windows":
		command = "rundll32"
		args = []string{"url.dll,FileProtocolHandler", targetURL}
	default:
		return fmt.Errorf("unsupported OS for browser open: %s", runtime.GOOS)
	}

	return exec.Command(command, args...).Start()
}

// BuildCallbackHTML returns the page shown in the browser after the OAuth
// callback; the app that started the login brings itself forward.
func BuildCallbackHTML(success bool) string {
	statusText := "Login successful"
	if !success {
		statusText = "Login failed"
	}
	return fmt.Sprintf(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>%s</title>
  </head>
  <body>
    <p>%s. You can close this tab and return to Yishan.</p>
  </body>
</html>
`, statusText, statusText)
}

func generateState(bytesLen int) (string, error) {
	raw := make([]byte, bytesLen)
	if _, err := rand.Read(raw); err != nil {
		return "", fmt.Errorf("generate state: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(raw), nil
}
