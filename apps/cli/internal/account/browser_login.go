package account

import (
	"context"
	"fmt"

	"yishan/apps/cli/internal/account/login"
	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/rpc"
)

// StartLoginParams selects the OAuth provider; empty means google.
type StartLoginParams struct {
	Provider string `json:"provider,omitempty"`
}

// StartLoginResult is the URL the caller opens in the user's browser.
type StartLoginResult struct {
	AuthorizationURL string `json:"authorizationUrl"`
}

// AppStartLogin starts a browser login, replacing any login still in progress.
// The caller opens AuthorizationURL and then calls AppFinishLogin.
func (r *Session) AppStartLogin(_ context.Context, req StartLoginParams) (StartLoginResult, error) {
	provider := req.Provider
	if provider == "" {
		provider = "google"
	}
	if provider != "google" && provider != "github" {
		return StartLoginResult{}, rpc.NewError(rpc.CodeInvalidParams, fmt.Sprintf("unsupported provider %q", provider))
	}

	r.mu.RLock()
	baseURL := ""
	if r.appCfg != nil {
		baseURL = r.appCfg.API.BaseURL
	}
	r.mu.RUnlock()

	pending, err := login.Start(login.FlowConfig{BaseURL: baseURL, Provider: provider})
	if err != nil {
		return StartLoginResult{}, err
	}
	r.loginMu.Lock()
	previous := r.pendingLogin
	r.pendingLogin = pending
	r.loginMu.Unlock()
	if previous != nil {
		previous.Close()
	}
	return StartLoginResult{AuthorizationURL: pending.AuthorizationURL}, nil
}

// AppFinishLogin waits for the browser login started by AppStartLogin and
// persists its tokens.
// Tokens apply in-process: local data does not depend on the account.
func (r *Session) AppFinishLogin(ctx context.Context) (rpc.OKResult, error) {
	r.loginMu.Lock()
	pending := r.pendingLogin
	r.loginMu.Unlock()
	if pending == nil {
		return rpc.OKResult{}, rpc.NewError(rpc.CodeNotFound, "no login in progress")
	}
	defer r.clearPendingLogin(pending)

	result, err := pending.Wait(ctx)
	if err != nil {
		return rpc.OKResult{}, err
	}
	if err := r.PersistAuthTokens(cloudapi.TokenUpdate{
		AccessToken:           result.AccessToken,
		RefreshToken:          result.RefreshToken,
		AccessTokenExpiresAt:  result.AccessTokenExpiresAt,
		RefreshTokenExpiresAt: result.RefreshTokenExpiresAt,
	}); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}

func (r *Session) clearPendingLogin(pending *login.Pending) {
	r.loginMu.Lock()
	defer r.loginMu.Unlock()
	if r.pendingLogin == pending {
		r.pendingLogin = nil
	}
}
