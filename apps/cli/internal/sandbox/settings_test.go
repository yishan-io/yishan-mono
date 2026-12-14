package sandbox

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"yishan/apps/cli/internal/preferences"
)

func TestLoadPolicy(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name    string
		stored  string
		mode    Mode
		folders []string
		wantErr string
	}{
		{name: "nothing stored", mode: ModeOff},
		{name: "empty value", stored: `{}`, mode: ModeOff},
		{name: "global only", stored: `{"write":{"mode":"record","folders":["/a"]}}`, mode: ModeRecord,
			folders: []string{"/a"}},
		{name: "project wins and folders merge", stored: `{"write":{"mode":"record","folders":["/a","/b"]},
			"projects":{"p":{"write":{"mode":"enforce","folders":["/b/","/c"]}}}}`, mode: ModeEnforce,
			folders: []string{"/a", "/b", "/c"}},
		{name: "project turns it off", stored: `{"write":{"mode":"enforce"},"projects":{"p":{"write":{"mode":"off"}}}}`,
			mode: ModeOff},
		{name: "project inherits the mode", stored: `{"write":{"mode":"enforce"},
			"projects":{"p":{"write":{"folders":["~/x"]}}}}`, mode: ModeEnforce,
			folders: []string{filepath.Join(home, "x")}},
		{name: "another project", stored: `{"projects":{"q":{"write":{"mode":"enforce"}}}}`, mode: ModeOff},
		{name: "unknown mode", stored: `{"write":{"mode":"strict"}}`, wantErr: "unknown sandbox mode"},
		{name: "relative folder", stored: `{"write":{"mode":"enforce","folders":["x"]}}`, wantErr: "not an absolute"},
		{name: "unreadable", stored: `[]`, wantErr: "decode the sandbox settings"},
		{name: "network is always off", stored: `{"write":{"mode":"record"},"network":{"mode":"enforce"}}`,
			mode: ModeRecord},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := loadPolicy(t.Context(), preferenceStub{value: tc.stored}, "p")
			if tc.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
					t.Fatalf("err = %v, want %q", err, tc.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if got.write.mode != tc.mode || !slices.Equal(got.write.folders, tc.folders) || got.network != ModeOff {
				t.Fatalf("got %+v, want mode %s and folders %v", got, tc.mode, tc.folders)
			}
		})
	}
}

func TestLoadPolicy_FailsWhenTheStoreFails(t *testing.T) {
	if _, err := loadPolicy(t.Context(), preferenceStub{err: errors.New("disk")}, "p"); err == nil {
		t.Fatal("want an error instead of running without the user's limits")
	}
}

// preferenceStub holds the stored sandbox settings; empty means none.
type preferenceStub struct {
	value string
	err   error
}

func (s preferenceStub) Get(_ context.Context, scope, key string) (preferences.Preference, error) {
	if s.err != nil || s.value == "" || scope != preferenceScope || key != preferenceKey {
		return preferences.Preference{}, s.err
	}
	return preferences.Preference{Found: true, Value: json.RawMessage(s.value)}, nil
}

func (preferenceStub) Set(context.Context, string, string, json.RawMessage, bool) (preferences.Preference, error) {
	return preferences.Preference{}, errors.New("read only")
}
