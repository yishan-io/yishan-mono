package app

import (
	"os"
	"path/filepath"
	"testing"
)

func TestADevelopmentHomeOwnsOnlyItsOwnContextRoots(t *testing.T) {
	userHome, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", userHome)
	t.Setenv("USERPROFILE", userHome)
	devHome := filepath.Join(userHome, ".yishan-dev")
	t.Setenv("YISHAN_HOME", devHome)
	own := filepath.Join(devHome, "contexts", "acme", "app")
	if err := os.MkdirAll(own, 0o755); err != nil {
		t.Fatal(err)
	}

	if !ownsContextRoot(own) {
		t.Fatal("the dev home does not own its own context root")
	}
	if ownsContextRoot(filepath.Join(userHome, ".yishan", "contexts", "acme", "app")) {
		t.Fatal("the dev home owns a context root of the default home")
	}
	if ownsContextRoot(filepath.Join(userHome, "code", "app", ".my-context")) {
		t.Fatal("the dev home owns the context directory of a user's clone")
	}
}

func TestTheDefaultHomeOwnsEveryContextRoot(t *testing.T) {
	userHome := t.TempDir()
	t.Setenv("HOME", userHome)
	t.Setenv("USERPROFILE", userHome)
	t.Setenv("YISHAN_HOME", "")

	if !ownsContextRoot(filepath.Join(userHome, "code", "app", ".my-context")) {
		t.Fatal("the default home does not own the context directory of a user's clone")
	}
}
