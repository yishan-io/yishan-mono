package claudesettings

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"yishan/apps/cli/internal/preferences"
)

// stubStore holds one stored value, or fails every read.
type stubStore struct {
	value json.RawMessage
	err   error
}

func (s stubStore) Get(_ context.Context, scope, key string) (preferences.Preference, error) {
	if s.err != nil {
		return preferences.Preference{}, s.err
	}
	if scope != preferenceScope || key != preferenceKey || s.value == nil {
		return preferences.Preference{}, nil
	}
	return preferences.Preference{Found: true, Value: s.value}, nil
}

func (stubStore) Set(context.Context, string, string, json.RawMessage, bool) (preferences.Preference, error) {
	return preferences.Preference{}, errors.New("read only")
}

func TestOpensInTerminal(t *testing.T) {
	cases := []struct {
		name  string
		store preferences.Store
		want  bool
	}{
		{"no store", nil, false},
		{"nothing stored", stubStore{}, false},
		{"chat", stubStore{value: json.RawMessage(`{"openIn":"chat"}`)}, false},
		{"terminal", stubStore{value: json.RawMessage(`{"openIn":"terminal"}`)}, true},
		{"unreadable", stubStore{value: json.RawMessage(`"terminal"`)}, false},
		{"store fails", stubStore{err: errors.New("disk")}, false},
	}
	for _, tc := range cases {
		if got := OpensInTerminal(t.Context(), tc.store); got != tc.want {
			t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
		}
	}
}
