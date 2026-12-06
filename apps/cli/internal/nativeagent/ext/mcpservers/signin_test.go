package mcpservers_test

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/mcp/oauth"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/nativeagent/credential"
	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
)

// oauthServer is an MCP server behind a minimal OAuth authorization server:
// dynamic client registration, PKCE authorization codes, bearer tokens.
type oauthServer struct {
	origin string

	mu         sync.Mutex
	challenges map[string]string
	tokens     map[string]bool
}

func startOAuthServer(t *testing.T) *oauthServer {
	t.Helper()
	s := &oauthServer{challenges: map[string]string{}, tokens: map[string]bool{}}
	mcpHandler := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return testServer() }, nil)
	mux := http.NewServeMux()
	mux.HandleFunc("/mcp", func(w http.ResponseWriter, r *http.Request) {
		if !s.valid(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")) {
			w.Header().Set("WWW-Authenticate",
				`Bearer resource_metadata="`+s.origin+`/.well-known/oauth-protected-resource/mcp"`)
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		mcpHandler.ServeHTTP(w, r)
	})
	mux.HandleFunc("/.well-known/oauth-protected-resource/mcp", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(
			w,
			http.StatusOK,
			map[string]any{"resource": s.origin + "/mcp", "authorization_servers": []string{s.origin}},
		)
	})
	mux.HandleFunc("/.well-known/oauth-authorization-server", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"issuer": s.origin, "authorization_endpoint": s.origin + "/authorize",
			"token_endpoint": s.origin + "/token", "registration_endpoint": s.origin + "/register",
			"response_types_supported": []string{"code"}, "code_challenge_methods_supported": []string{"S256"},
			"token_endpoint_auth_methods_supported": []string{"none"},
		})
	})
	mux.HandleFunc("/register", s.register)
	mux.HandleFunc("/authorize", s.authorize)
	mux.HandleFunc("/token", s.token)
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	s.origin = server.URL
	return s
}

func (s *oauthServer) valid(token string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.tokens[token]
}

func (s *oauthServer) register(w http.ResponseWriter, r *http.Request) {
	var metadata map[string]any
	_ = json.NewDecoder(r.Body).Decode(&metadata)
	metadata["client_id"] = "client-1"
	writeJSON(w, http.StatusCreated, metadata)
}

// authorize approves at once: it redirects back with a code.
func (s *oauthServer) authorize(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	code := rand.Text()
	s.mu.Lock()
	s.challenges[code] = query.Get("code_challenge")
	s.mu.Unlock()
	redirect, err := url.Parse(query.Get("redirect_uri"))
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	back := redirect.Query()
	back.Set("code", code)
	back.Set("state", query.Get("state"))
	redirect.RawQuery = back.Encode()
	http.Redirect(w, r, redirect.String(), http.StatusFound)
}

func (s *oauthServer) token(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil || r.PostForm.Get("grant_type") != "authorization_code" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "unsupported_grant_type"})
		return
	}
	digest := sha256.Sum256([]byte(r.PostForm.Get("code_verifier")))
	s.mu.Lock()
	defer s.mu.Unlock()
	challenge, ok := s.challenges[r.PostForm.Get("code")]
	delete(s.challenges, r.PostForm.Get("code"))
	if !ok || challenge != base64.RawURLEncoding.EncodeToString(digest[:]) {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "invalid_grant"})
		return
	}
	access := rand.Text()
	s.tokens[access] = true
	writeJSON(w, http.StatusOK, map[string]any{"access_token": access, "token_type": "Bearer", "expires_in": 3600})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// browser follows the authorization URL to the loopback callback, as a
// browser the user approves in would.
type browser struct{ err chan error }

func newBrowser() *browser { return &browser{err: make(chan error, 1)} }

func (b *browser) ShowAuthorizationURL(u oauth.URL) {
	go func() {
		response, err := http.Get(u.Href()) //nolint:gosec,noctx // the test's own server
		if err == nil {
			err = response.Body.Close()
		}
		b.err <- err
	}()
}

func (b *browser) PromptForRedirectURL(ctx context.Context) (string, error) {
	<-ctx.Done()
	return "", context.Cause(ctx)
}

func newSealer(t *testing.T) *credential.Cipher {
	t.Helper()
	key := make([]byte, credential.KeySize)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}
	cipher, err := credential.NewCipher(key)
	if err != nil {
		t.Fatal(err)
	}
	return cipher
}

// Signing in to an OAuth server stores its tokens, encrypted, and a session
// then calls its tools.
func TestSignInLetsSessionsCallTheServer(t *testing.T) {
	server := startOAuthServer(t)
	agent, root := newAgent(t, map[string]any{"secure": map[string]any{"url": server.origin + "/mcp"}}, newSealer(t))
	if err := agent.CheckSignInMCP("", "secure"); err != nil {
		t.Fatal(err)
	}
	b := newBrowser()

	if err := agent.SignInMCP(t.Context(), "", "secure", b); err != nil {
		t.Fatal(err)
	}

	if err := <-b.err; err != nil {
		t.Fatalf("browser: %v", err)
	}
	agentDir := filepath.Join(root, "agent")
	if _, err := os.Stat(filepath.Join(agentDir, "mcp-auth.json")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("plain mcp-auth.json: %v, want none", err)
	}
	sealed, err := os.ReadFile(filepath.Join(agentDir, "mcp-auth.sealed"))
	if err != nil || !credential.IsSealed(sealed) || strings.Contains(string(sealed), "access_token") {
		t.Fatalf("sealed sign-ins = %q, %v", sealed, err)
	}
	opened := openWith(t, agent, root, nil, []ai.FauxResponseStep{
		toolCall("mcp__secure__echo", map[string]any{"text": "hi"}),
		reply("done"),
	})
	promptAndWait(t, opened, "use the tool")
	if results := toolResults(t, opened); len(results) != 1 || blockText(results[0]) != "echo: hi" {
		t.Fatalf("tool results = %+v, want the echo", results)
	}

	if signedOut, err := agent.SignOutMCP("", "secure"); err != nil || !signedOut {
		t.Fatalf("sign out = %v, %v", signedOut, err)
	}
}

func TestSignInRefusesServersItCannotSignInTo(t *testing.T) {
	agent, _ := newAgent(t, map[string]any{
		"local": localServer(t),
		"keyed": map[string]any{"url": "https://x.example.com/mcp", "headers": map[string]string{"Authorization": "k"}},
	}, nil)
	for name, want := range map[string]error{
		"local": mcpservers.ErrNoOAuth, "keyed": mcpservers.ErrNoOAuth, "nope": mcpservers.ErrUnknownServer,
	} {
		if err := agent.CheckSignInMCP("", name); !errors.Is(err, want) {
			t.Errorf("%s: err = %v, want %v", name, err, want)
		}
	}
}
