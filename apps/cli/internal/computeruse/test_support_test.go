package computeruse

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"yishan/apps/cli/internal/computeruse/ocu"
	"yishan/apps/cli/internal/preferences"
)

// memoryPreferences is a preferences.Store in memory.
type memoryPreferences map[string]json.RawMessage

func (m memoryPreferences) Get(_ context.Context, scope, key string) (preferences.Preference, error) {
	value, ok := m[scope+"/"+key]
	return preferences.Preference{Found: ok, Value: value}, nil
}

func (m memoryPreferences) Set(
	_ context.Context, scope, key string, value json.RawMessage, _ bool,
) (preferences.Preference, error) {
	m[scope+"/"+key] = value
	return preferences.Preference{Found: true, Value: value}, nil
}

// newTestService serves computer use from an empty tools dir whose
// downloads fail, so no test reaches GitHub.
func newTestService(t *testing.T) (*Service, *ocu.Installer) {
	t.Helper()
	installer := ocu.NewInstaller(filepath.Join(t.TempDir(), ocu.ServerName))
	installer.BaseURL = "http://127.0.0.1:1"
	return NewService(Deps{Installer: installer, Preferences: memoryPreferences{}}), installer
}

// fakeInstall puts a script where the pinned release's binary goes; on Unix
// it appends its arguments to <binary>.calls.
func fakeInstall(t *testing.T, installer *ocu.Installer) string {
	t.Helper()
	dir := filepath.Join(installer.Root, ocu.Version)
	binary := filepath.Join(dir, "open-computer-use")
	switch runtime.GOOS {
	case "darwin":
		binary = filepath.Join(dir, "Open Computer Use.app", "Contents", "MacOS", "OpenComputerUse")
	case "windows":
		binary += ".exe"
	}
	if err := os.MkdirAll(filepath.Dir(binary), 0o755); err != nil {
		t.Fatal(err)
	}
	script := "#!/bin/sh\necho \"$@\" >> \"$0.calls\"\n"
	if err := os.WriteFile(binary, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return binary
}
