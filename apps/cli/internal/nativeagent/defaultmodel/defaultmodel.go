// Package defaultmodel keeps the user's default model for the Yishan agent in
// the account's preferences: the model every new session without a model of
// its own starts with, whoever opens it (the desktop, a task run, a
// scheduled job).
package defaultmodel

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/rpc"
)

// The default model lives in the account's preferences table.
const (
	preferenceScope = "account"
	preferenceKey   = "agent.defaultModel"
)

// The agentSession methods that read and set the default model.
const (
	MethodGet = "agentSession.getDefaultModel"
	MethodSet = "agentSession.setDefaultModel"
)

// DefaultModel is a model as provider plus model id; both are empty when no
// default is set. ModelID is the exact id, slashes included.
type DefaultModel struct {
	Provider string `json:"provider"`
	ModelID  string `json:"modelId"`
}

// Load reads the default model. A missing store, a missing entry or an
// unreadable value all mean none.
func Load(ctx context.Context, store preferences.Store) DefaultModel {
	if store == nil {
		return DefaultModel{}
	}
	pref, err := store.Get(ctx, preferenceScope, preferenceKey)
	if err != nil || !pref.Found {
		if err != nil {
			log.Warn().Err(err).Msg("read the default model; using none")
		}
		return DefaultModel{}
	}
	var stored DefaultModel
	if err := json.Unmarshal(pref.Value, &stored); err != nil {
		log.Warn().Err(err).Msg("decode the default model; using none")
		return DefaultModel{}
	}
	return stored
}

// Service serves the default model to the desktop.
type Service struct{ store preferences.Store }

// NewService builds the service over the preferences store.
func NewService(store preferences.Store) *Service { return &Service{store: store} }

// Register binds the default model methods. They work while the agent is
// off, so the desktop can show and change the setting.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, MethodGet, s.get)
	rpc.Register(router, MethodSet, s.set)
}

func (s *Service) get(ctx context.Context) (DefaultModel, error) {
	return Load(ctx, s.store), nil
}

// set stores the default model; an empty one clears it.
func (s *Service) set(ctx context.Context, model DefaultModel) (DefaultModel, error) {
	model = DefaultModel{Provider: strings.TrimSpace(model.Provider), ModelID: strings.TrimSpace(model.ModelID)}
	if (model.Provider == "") != (model.ModelID == "") {
		return DefaultModel{}, rpc.NewError(rpc.CodeInvalidParams, "provider and modelId are set together")
	}
	if s.store == nil {
		return DefaultModel{}, rpc.NewError(rpc.CodeServerError, "preference store is unavailable")
	}
	raw, err := json.Marshal(model)
	if err != nil {
		return DefaultModel{}, err
	}
	if _, err := s.store.Set(ctx, preferenceScope, preferenceKey, raw, false); err != nil {
		return DefaultModel{}, err
	}
	return model, nil
}
