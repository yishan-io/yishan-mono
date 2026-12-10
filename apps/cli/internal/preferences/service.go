// Package preferences owns opaque preferences and their RPC methods.
package preferences

import (
	"context"
	"encoding/json"
	"yishan/apps/cli/internal/rpc"
)

// Store is the generic persistence port for opaque JSON preferences.
type Store interface {
	Get(context.Context, string, string) (Preference, error)
	Set(context.Context, string, string, json.RawMessage, bool) (Preference, error)
}

// Deps are the dependencies of the preferences service.
type Deps struct {
	Store Store
	// OnSet, if set, is told of each stored value after a successful Set,
	// for the daemon work that follows a setting. The service itself still
	// never interprets a value.
	OnSet func(scope, key string, value json.RawMessage)
}

// Service implements the preferences RPC namespace.
type Service struct{ deps Deps }

// NewService builds the preferences service.
func NewService(deps Deps) *Service { return &Service{deps: deps} }

// Limits are byte counts. Scope and key are opaque: do not trim or normalize.
const (
	maxScopeBytes = 1024
	maxKeyBytes   = 256
	maxValueBytes = 1024 * 1024
)

func validateAddress(scope, key string) error {
	if len(scope) == 0 || len(scope) > maxScopeBytes {
		return rpc.NewError(rpc.CodeInvalidParams, "scope must contain 1..1024 bytes")
	}
	if len(key) == 0 || len(key) > maxKeyBytes {
		return rpc.NewError(rpc.CodeInvalidParams, "key must contain 1..256 bytes")
	}
	return nil
}

// Get returns {found:false} or {found:true,value:JSON}, including null.
func (s *Service) Get(ctx context.Context, request GetParams) (Preference, error) {
	if err := validateAddress(request.Scope, request.Key); err != nil {
		return Preference{}, err
	}
	if s.deps.Store == nil {
		return Preference{}, rpc.NewError(rpc.CodeServerError, "preference store is unavailable")
	}
	return s.deps.Store.Get(ctx, request.Scope, request.Key)
}

// Set stores uninterpreted JSON and returns the authoritative value.
func (s *Service) Set(ctx context.Context, request SetParams) (Preference, error) {
	if err := validateAddress(request.Scope, request.Key); err != nil {
		return Preference{}, err
	}
	if len(request.Value) == 0 || len(request.Value) > maxValueBytes || !json.Valid(request.Value) {
		return Preference{}, rpc.NewError(
			rpc.CodeInvalidParams,
			"value must be valid JSON of at most 1048576 bytes",
		)
	}
	if s.deps.Store == nil {
		return Preference{}, rpc.NewError(rpc.CodeServerError, "preference store is unavailable")
	}
	stored, err := s.deps.Store.Set(ctx, request.Scope, request.Key, request.Value, request.InitializeOnly)
	if err == nil && s.deps.OnSet != nil {
		s.deps.OnSet(request.Scope, request.Key, stored.Value)
	}
	return stored, err
}
