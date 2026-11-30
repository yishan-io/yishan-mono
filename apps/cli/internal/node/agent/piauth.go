package agent

import (
	"context"
	"errors"
	"os"

	piauth "yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/rpc"
)

// Pi provider credential handlers: adapters for the piauth store. The store
// itself (auth.json format, locking, ambient detection) lives in
// internal/agent/pi/home.

// PiProviderListResult lists provider metadata without credential values.
type PiProviderListResult struct {
	Providers []piauth.Entry `json:"providers"`
}

func (s *Service) ListProviders(ctx context.Context) (PiProviderListResult, error) {
	if s.deps.PIAuth == nil {
		return PiProviderListResult{}, rpc.NewRPCError(rpc.CodeServerError, "pi agent auth store is unavailable")
	}
	entries, err := s.deps.PIAuth.List()
	if err != nil {
		return PiProviderListResult{}, mapPiAuthError(err)
	}
	return PiProviderListResult{Providers: entries}, nil
}

func (s *Service) SaveProvider(ctx context.Context, req rpc.PiSaveProviderParams) (rpc.OKResult, error) {
	if s.deps.PIAuth == nil {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeServerError, "pi agent auth store is unavailable")
	}
	if err := s.deps.PIAuth.Save(req.Provider, piauth.CredentialInput{Key: req.Key, Env: req.Env}); err != nil {
		return rpc.OKResult{}, mapPiAuthError(err)
	}
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) RemoveProvider(ctx context.Context, req rpc.PiRemoveProviderParams) (rpc.OKResult, error) {
	if s.deps.PIAuth == nil {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeServerError, "pi agent auth store is unavailable")
	}
	if err := s.deps.PIAuth.Remove(req.Provider); err != nil {
		return rpc.OKResult{}, mapPiAuthError(err)
	}
	return rpc.OKResult{OK: true}, nil
}

// mapPiAuthError converts store errors into typed RPC errors: validation
// problems become invalid-params, lock contention and IO failures become
// server errors with actionable messages.
func mapPiAuthError(err error) error {
	if errors.Is(err, piauth.ErrLocked) {
		return rpc.NewRPCError(rpc.CodeServerError, "pi is updating provider credentials; try again")
	}
	if errors.Is(err, piauth.ErrCorrupt) {
		return rpc.NewRPCError(rpc.CodeServerError, "pi auth file is corrupt; check ~/.yishan/pi/agent/auth.json")
	}
	var rpcErr *rpc.Error
	if errors.As(err, &rpcErr) {
		return err
	}
	// IO/OS failures (permission, missing dir, disk) are server-side problems,
	// not client parameter errors.
	var pathErr *os.PathError
	if errors.As(err, &pathErr) {
		return rpc.NewRPCError(rpc.CodeServerError, err.Error())
	}
	return rpc.NewRPCError(rpc.CodeInvalidParams, err.Error())
}
