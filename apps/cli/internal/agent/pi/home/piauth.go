package home

import (
	"context"
	"errors"
	"os"

	"yishan/apps/cli/internal/rpc"
)

// RegisterProviderRPC binds the provider credential methods. A nil store also
// supports registration for contract generation.
func (s *Store) RegisterProviderRPC(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodPiListProviders, s.listProviders)
	rpc.Register(router, rpc.MethodPiSaveProvider, s.saveProvider)
	rpc.Register(router, rpc.MethodPiRemoveProvider, s.removeProvider)
}

// PiProviderListResult lists provider metadata without credential values.
type PiProviderListResult struct {
	Providers []Entry `json:"providers"`
}

func (s *Store) listProviders(_ context.Context) (PiProviderListResult, error) {
	if s == nil {
		return PiProviderListResult{}, rpc.NewRPCError(rpc.CodeServerError, "pi agent auth store is unavailable")
	}
	entries, err := s.List()
	if err != nil {
		return PiProviderListResult{}, mapPiAuthError(err)
	}
	return PiProviderListResult{Providers: entries}, nil
}

func (s *Store) saveProvider(_ context.Context, req rpc.PiSaveProviderParams) (rpc.OKResult, error) {
	if s == nil {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeServerError, "pi agent auth store is unavailable")
	}
	if err := s.Save(req.Provider, CredentialInput{Key: req.Key, Env: req.Env}); err != nil {
		return rpc.OKResult{}, mapPiAuthError(err)
	}
	return rpc.OKResult{OK: true}, nil
}

func (s *Store) removeProvider(_ context.Context, req rpc.PiRemoveProviderParams) (rpc.OKResult, error) {
	if s == nil {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeServerError, "pi agent auth store is unavailable")
	}
	if err := s.Remove(req.Provider); err != nil {
		return rpc.OKResult{}, mapPiAuthError(err)
	}
	return rpc.OKResult{OK: true}, nil
}

// mapPiAuthError converts store errors into typed RPC errors: validation
// problems become invalid-params, lock contention and IO failures become
// server errors with actionable messages.
func mapPiAuthError(err error) error {
	if errors.Is(err, ErrLocked) {
		return rpc.NewRPCError(rpc.CodeServerError, "pi is updating provider credentials; try again")
	}
	if errors.Is(err, ErrCorrupt) {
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
