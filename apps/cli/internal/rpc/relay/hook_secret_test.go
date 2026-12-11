package relay

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHookSecrets_IssueAsksTheRelayForTheHookOfThisNode(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		var body map[string]string
		_ = json.NewDecoder(request.Body).Decode(&body)
		if request.Method != http.MethodPost || request.URL.String() != "/api/v1/me/hooks/secret" ||
			request.Header.Get("Authorization") != "Bearer token" || body["nodeId"] != "node-1" ||
			body["hookId"] != "hook-1" {
			http.Error(writer, `{"error":"unexpected request"}`, http.StatusBadRequest)
			return
		}
		_, _ = writer.Write([]byte(`{"url":"https://relay/h/u/node-1/hook-1","secret":"s"}`))
	}))
	defer server.Close()
	for _, address := range []string{server.URL, "ws" + strings.TrimPrefix(server.URL, "http") + "/ws?x=1"} {
		secrets := NewHookSecrets(
			HookSecretsConfig{Enabled: true, URL: address, NodeID: "node-1", StaticToken: "token"},
		)
		hookURL, secret, err := secrets.Issue(context.Background(), "hook-1")
		// The path is the relay's; the host is the one this daemon uses.
		if err != nil || hookURL != server.URL+"/h/u/node-1/hook-1" || secret != "s" {
			t.Fatalf("issue at %s = %q, %q, %v", address, hookURL, secret, err)
		}
	}
}

func TestHookSecrets_IssueFailures(t *testing.T) {
	answer := func(status int, body string) string {
		server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
			writer.WriteHeader(status)
			_, _ = writer.Write([]byte(body))
		}))
		t.Cleanup(server.Close)
		return server.URL
	}
	for name, test := range map[string]struct {
		cfg  HookSecretsConfig
		want string
		is   error
	}{
		"signed out": {cfg: HookSecretsConfig{Enabled: true, URL: "https://relay.test"}, is: ErrSignedOut},
		"no relay":   {cfg: HookSecretsConfig{StaticToken: "t"}, is: ErrDisabled},
		"refused": {
			cfg:  HookSecretsConfig{Enabled: true, StaticToken: "t", URL: answer(401, `{"error":"unauthorized"}`)},
			want: "401: unauthorized",
		},
		"an answer without a url": {
			cfg:  HookSecretsConfig{Enabled: true, StaticToken: "t", URL: answer(200, `{"secret":"s3cret"}`)},
			want: "without a URL",
		},
	} {
		_, _, err := NewHookSecrets(test.cfg).Issue(context.Background(), "hook-1")
		if err == nil || !strings.Contains(err.Error(), test.want) || (test.is != nil && !errors.Is(err, test.is)) {
			t.Errorf("%s: err = %v", name, err)
		}
		if err != nil && strings.Contains(err.Error(), "s3cret") {
			t.Errorf("%s: the error holds the secret", name)
		}
	}
}
