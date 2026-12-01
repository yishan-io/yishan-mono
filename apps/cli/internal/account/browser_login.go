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

// FinishLoginResult reports a completed login. AccountChanged means the signed-in
// user differs from the account whose data dir this daemon opened at boot, so
// the daemon must restart to open the new account's data. Tokens never need a
// restart: they are applied in-process.
type FinishLoginResult struct {
	AccountChanged bool `json:"accountChanged"`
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
func (r *Session) AppFinishLogin(ctx context.Context) (FinishLoginResult, error) {
	r.loginMu.Lock()
	pending := r.pendingLogin
	r.loginMu.Unlock()
	if pending == nil {
		return FinishLoginResult{}, rpc.NewError(rpc.CodeNotFound, "no login in progress")
	}
	defer r.clearPendingLogin(pending)

	result, err := pending.Wait(ctx)
	if err != nil {
		return FinishLoginResult{}, err
	}

	r.mu.RLock()
	baseURL, dataUserID := "", r.dataUserID
	if r.appCfg != nil {
		baseURL = r.appCfg.API.BaseURL
	}
	r.mu.RUnlock()

	userID := ResolveUserID(baseURL, result.AccessToken)
	if err := r.PersistAuthTokens(cloudapi.TokenUpdate{
		AccessToken:           result.AccessToken,
		RefreshToken:          result.RefreshToken,
		AccessTokenExpiresAt:  result.AccessTokenExpiresAt,
		RefreshTokenExpiresAt: result.RefreshTokenExpiresAt,
		UserID:                userID,
	}); err != nil {
		return FinishLoginResult{}, err
	}
	return FinishLoginResult{AccountChanged: dataAccountOf(userID) != dataUserID}, nil
}

func (r *Session) clearPendingLogin(pending *login.Pending) {
	r.loginMu.Lock()
	defer r.loginMu.Unlock()
	if r.pendingLogin == pending {
		r.pendingLogin = nil
	}
}

// ResolveUserID reads the user id from the access token's sub claim, falling
// back to a WhoAmI call so a persisted user_id always matches the new account.
// It returns "" when neither works.
func ResolveUserID(baseURL string, accessToken string) string {
	if userID, ok := cloudapi.ParseUserIDFromJWT(accessToken); ok {
		return userID
	}
	me, err := cloudapi.NewClient(baseURL, accessToken, "", "", "", nil).WhoAmI()
	if err != nil {
		return ""
	}
	return me.User.ID
}
