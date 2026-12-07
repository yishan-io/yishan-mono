package nativeagent

import (
	"path/filepath"
	"reflect"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
)

// Each session builds its scoped extensions from its own scope.
func TestOpenBuildsScopedExtensionsFromTheSessionsScope(t *testing.T) {
	root := t.TempDir()
	t.Setenv("PIG_HOME", filepath.Join(root, "pighome"))
	var scopes []scope.Scope
	agent, err := New(t.Context(), Options{
		AgentDir: filepath.Join(root, "agent"), SessionsRoot: filepath.Join(root, "sessions"),
		UserHome: filepath.Join(root, "home"),
		ScopedExtensions: func(s scope.Scope) []extension.InlineExtension {
			scopes = append(scopes, s)
			return nil
		},
	})
	mustNoErr(t, err)
	t.Cleanup(agent.Close)
	want := scope.Scope{WorkspaceID: "w1", ProjectID: "p1"}
	opened, err := agent.Open(t.Context(), session.OpenOptions{SessionID: "s1", CWD: root, Scope: want})
	mustNoErr(t, err)
	t.Cleanup(func() { opened.Stop() })
	want.CWD = root // the session's working directory and id join its scope
	want.SessionID = "s1"
	if len(scopes) != 1 || !reflect.DeepEqual(scopes[0], want) {
		t.Fatalf("scopes = %+v, want [%+v]", scopes, want)
	}
}
