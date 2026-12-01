// Package preferences owns opaque preferences and their RPC methods.
package preferences

import (
	"context"
	"encoding/json"
	"yishan/apps/cli/internal/rpc"
)

// PreferenceStore is the generic persistence port for opaque JSON preferences.
type PreferenceStore interface {
	Get(context.Context, string, string) (Preference, error)
	Set(context.Context, string, string, json.RawMessage, bool) (Preference, error)
}

// Deps are the dependencies of the preferences service.
type Deps struct{ Store PreferenceStore }

// Service implements the preferences RPC namespace.
type Service struct{ deps Deps }

// NewService builds the preferences service.
func NewService(deps Deps) *Service { return &Service{deps: deps} }

// Register binds preference methods to their wire names.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, MethodPreferencesGet, s.GetPreference)
	rpc.Register(router, MethodPreferencesSet, s.SetPreference)
}

// Limits are byte counts. Scope and key are opaque: do not trim or normalize.
const (
	maxPreferenceScopeBytes = 1024
	maxPreferenceKeyBytes   = 256
	maxPreferenceValueBytes = 1024 * 1024
)

func validatePreferenceAddress(scope, key string) error {
	if len(scope) == 0 || len(scope) > maxPreferenceScopeBytes {
		return rpc.NewRPCError(rpc.CodeInvalidParams, "scope must contain 1..1024 bytes")
	}
	if len(key) == 0 || len(key) > maxPreferenceKeyBytes {
		return rpc.NewRPCError(rpc.CodeInvalidParams, "key must contain 1..256 bytes")
	}
	return nil
}

// GetPreference returns {found:false} or {found:true,value:JSON}, including null.
func (s *Service) GetPreference(ctx context.Context, request PreferencesGetParams) (Preference, error) {
	if err := validatePreferenceAddress(request.Scope, request.Key); err != nil {
		return Preference{}, err
	}
	if s.deps.Store == nil {
		return Preference{}, rpc.NewRPCError(rpc.CodeServerError, "preference store is unavailable")
	}
	return s.deps.Store.Get(ctx, request.Scope, request.Key)
}

// SetPreference stores uninterpreted JSON and returns the authoritative value.
func (s *Service) SetPreference(ctx context.Context, request PreferencesSetParams) (Preference, error) {
	if err := validatePreferenceAddress(request.Scope, request.Key); err != nil {
		return Preference{}, err
	}
	if len(request.Value) == 0 || len(request.Value) > maxPreferenceValueBytes || !json.Valid(request.Value) {
		return Preference{}, rpc.NewRPCError(
			rpc.CodeInvalidParams,
			"value must be valid JSON of at most 1048576 bytes",
		)
	}
	if s.deps.Store == nil {
		return Preference{}, rpc.NewRPCError(rpc.CodeServerError, "preference store is unavailable")
	}
	return s.deps.Store.Set(ctx, request.Scope, request.Key, request.Value, request.InitializeOnly)
}
