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
			if got.write.mode != tc.mode || !slices.Equal(got.write.folders, tc.folders) ||
				got.network.mode != ModeOff {
				t.Fatalf("got %+v, want mode %s and folders %v", got, tc.mode, tc.folders)
			}
		})
	}
}

func TestLoadPolicy_Network(t *testing.T) {
	cases := []struct {
		name, stored string
		write, mode  Mode
		domains      []string
		wantErr      string
	}{
		{name: "independent of writes", stored: `{"write":{"mode":"record"},"network":{"mode":"enforce"}}`,
			write: ModeRecord, mode: ModeEnforce},
		{name: "project wins and domains merge", stored: `{"network":{"mode":"enforce","domains":["A.com","b.com"]},
			"projects":{"p":{"network":{"mode":"record","domains":["b.com.","*.c.com"]}}}}`,
			write: ModeOff, mode: ModeRecord, domains: []string{"a.com", "b.com", "*.c.com"}},
		{name: "project inherits the mode", stored: `{"network":{"mode":"enforce"},
			"projects":{"p":{"write":{"mode":"enforce"},"network":{"domains":["a.com"]}}}}`,
			write: ModeEnforce, mode: ModeEnforce, domains: []string{"a.com"}},
		{name: "unknown mode", stored: `{"network":{"mode":"strict"}}`, wantErr: "unknown sandbox mode"},
		{name: "not a domain", stored: `{"network":{"domains":["https://a.com"]}}`, wantErr: "the allowed domain"},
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
			if got.write.mode != tc.write || got.network.mode != tc.mode ||
				!slices.Equal(got.network.domains, tc.domains) {
				t.Fatalf("got %+v, want writes %s, network %s and domains %v", got, tc.write, tc.mode, tc.domains)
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
