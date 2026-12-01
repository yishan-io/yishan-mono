package account

import (
	"context"

	"github.com/rs/zerolog/log"
	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/rpc"
)

// AccessTokenResult contains the current access token and its optional expiry.
type AccessTokenResult struct {
	AccessToken          string `json:"accessToken"`
	AccessTokenExpiresAt string `json:"accessTokenExpiresAt,omitempty"`
}

// AuthStatusResult reports authentication without returning credentials.
type AuthStatusResult struct {
	Authenticated        bool   `json:"authenticated"`
	AccessTokenExpiresAt string `json:"accessTokenExpiresAt,omitempty"`
}

// Register binds the account authentication methods.
func (s *Session) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodAppPersistAuthTokens, s.AppPersistAuthTokens)
	rpc.RegisterNoParams(router, rpc.MethodAppGetAccessToken, s.AppGetAccessToken)
	rpc.RegisterNoParams(router, rpc.MethodAppCheckAuthStatus, s.AppCheckAuthStatus)
	rpc.Register(router, rpc.MethodAppStartLogin, s.AppStartLogin)
	rpc.RegisterNoParams(router, rpc.MethodAppFinishLogin, s.AppFinishLogin)
	rpc.RegisterNoParams(router, rpc.MethodAppLogout, func(context.Context) (rpc.OKResult, error) {
		return rpc.OKResult{OK: true}, s.ClearAuthState()
	})
	rpc.RegisterNoParams(router, rpc.MethodAppReloadAuthConfig, func(context.Context) (rpc.OKResult, error) {
		return rpc.OKResult{OK: true}, s.ReloadAuthConfig()
	})
}

func (s *Session) AppPersistAuthTokens(ctx context.Context, req cloudapi.TokenUpdate) (rpc.OKResult, error) {
	if req.AccessToken == "" {
		return rpc.OKResult{}, rpc.NewError(rpc.CodeInvalidParams, "accessToken is required")
	}
	if err := s.PersistAuthTokens(req); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}

func (s *Session) AppGetAccessToken(ctx context.Context) (AccessTokenResult, error) {
	accessToken, expiresAt, err := s.EnsureFreshAccessToken()
	if err != nil {
		return AccessTokenResult{}, err
	}
	return AccessTokenResult{AccessToken: accessToken, AccessTokenExpiresAt: expiresAt}, nil
}

func (s *Session) AppCheckAuthStatus(ctx context.Context) (AuthStatusResult, error) {
	authenticated, expiresAt, err := s.CheckAuthStatus()
	if err != nil {
		log.Warn().Err(err).Msg("failed to check authentication status")
		return AuthStatusResult{Authenticated: false}, nil
	}
	return AuthStatusResult{Authenticated: authenticated, AccessTokenExpiresAt: expiresAt}, nil
}
