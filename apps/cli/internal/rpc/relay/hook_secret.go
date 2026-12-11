package relay

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	hookSecretPath    = "/api/v1/me/hooks/secret"
	hookSecretTimeout = 15 * time.Second
	maxHookReplyBytes = 16 << 10
)

var (
	// ErrSignedOut reports a call that needs a signed-in user.
	ErrSignedOut = errors.New("sign in to use the relay")
	// ErrDisabled reports a daemon that runs without a relay.
	ErrDisabled = errors.New("this daemon runs without a relay")
)

// HookSecretsConfig wires HookSecrets; its fields are those of ClientConfig.
type HookSecretsConfig struct {
	Session     TokenSource
	NodeID      string
	Enabled     bool
	URL         string
	StaticToken string
}

// HookSecrets asks the relay for the URL and the signing secret of this
// node's webhooks. The relay derives both and stores nothing.
type HookSecrets struct {
	cfg    HookSecretsConfig
	client *http.Client
}

// NewHookSecrets builds the client.
func NewHookSecrets(cfg HookSecretsConfig) *HookSecrets {
	return &HookSecrets{cfg: cfg, client: &http.Client{Timeout: hookSecretTimeout}}
}

// Issue returns the URL and the secret of the webhook hookID on this node.
func (h *HookSecrets) Issue(ctx context.Context, hookID string) (hookURL, secret string, err error) {
	if !h.cfg.Enabled || h.cfg.URL == "" {
		return "", "", ErrDisabled
	}
	endpoint, err := hookSecretEndpoint(h.cfg.URL)
	if err != nil {
		return "", "", err
	}
	token, err := h.token()
	if err != nil {
		return "", "", err
	}
	body, err := json.Marshal(map[string]string{"nodeId": h.cfg.NodeID, "hookId": hookID})
	if err != nil {
		return "", "", fmt.Errorf("encode hook secret request: %w", err)
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return "", "", fmt.Errorf("build hook secret request: %w", err)
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("Content-Type", "application/json")
	answered, secret, err := h.send(request)
	if err != nil {
		return "", "", err
	}
	hookURL, err = atRelay(endpoint, answered)
	return hookURL, secret, err
}

// atRelay is the hook URL the relay answered, on the address this daemon
// reaches the relay at: a relay run with wrangler dev names its production
// host, where the hook does not exist.
func atRelay(endpoint, answered string) (string, error) {
	base, err := url.Parse(endpoint)
	if err != nil {
		return "", fmt.Errorf("parse relay url: %w", err)
	}
	hook, err := url.Parse(answered)
	if err != nil {
		return "", fmt.Errorf("parse the hook url of the relay: %w", err)
	}
	hook.Scheme, hook.Host = base.Scheme, base.Host
	return hook.String(), nil
}

func (h *HookSecrets) token() (string, error) {
	if h.cfg.StaticToken != "" {
		return h.cfg.StaticToken, nil
	}
	if h.cfg.Session == nil || !h.cfg.Session.APIConfigured() {
		return "", ErrSignedOut
	}
	token, _, err := h.cfg.Session.EnsureFreshAccessToken()
	if err != nil {
		return "", fmt.Errorf("get access token: %w", err)
	}
	return token, nil
}

func (h *HookSecrets) send(request *http.Request) (string, string, error) {
	response, err := h.client.Do(request)
	if err != nil {
		return "", "", fmt.Errorf("ask the relay: %w", err)
	}
	defer response.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(response.Body, maxHookReplyBytes))
	if err != nil {
		return "", "", fmt.Errorf("read the relay's answer: %w", err)
	}
	var answer struct {
		URL    string `json:"url"`
		Secret string `json:"secret"`
		Error  string `json:"error"`
	}
	decodeErr := json.Unmarshal(raw, &answer)
	if response.StatusCode != http.StatusOK {
		return "", "", fmt.Errorf("the relay answered %d: %s", response.StatusCode, answer.Error)
	}
	if decodeErr != nil || answer.URL == "" || answer.Secret == "" {
		return "", "", errors.New("the relay answered without a URL and a secret") // never the answer: it may hold one
	}
	return answer.URL, answer.Secret, nil
}

// hookSecretEndpoint is the HTTP address of the secret endpoint on the relay
// whose address is raw (http, https, ws or wss).
func hookSecretEndpoint(raw string) (string, error) {
	normalized, err := normalizeWSURL(raw)
	if err != nil {
		return "", err
	}
	parsed, err := url.Parse(normalized)
	if err != nil {
		return "", fmt.Errorf("parse relay url: %w", err)
	}
	parsed.Scheme = strings.Replace(parsed.Scheme, "ws", "http", 1)
	parsed.Path, parsed.RawPath, parsed.RawQuery = hookSecretPath, "", ""
	return parsed.String(), nil
}
