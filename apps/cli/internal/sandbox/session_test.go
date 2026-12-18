package sandbox

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/git"
)

func TestSession_CheckWrite(t *testing.T) {
	c := newCheckout(t)
	shells := filepath.Join(c.root, "shells")
	store := &memoryStore{}
	service := NewService(Deps{
		Preferences: preferenceStub{value: `{"write":{"mode":"enforce"}}`}, Store: store,
		HooksDir: git.NewClient().HooksDir, Folders: []string{}, ShellDir: shells,
	})
	session := service.OpenSession(Owner{Kind: OwnerChat, SessionID: "s"}, c.worktree)
	defer session.Close()
	if err := os.Symlink("loop", filepath.Join(c.worktree, "loop")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("../main/new", filepath.Join(c.worktree, "relative")); err != nil {
		t.Fatal(err)
	}
	cases := map[string]bool{
		c.worktree + "/new/file": true, c.main + "/.git/config": true, "/dev/null": true,
		c.main + "/file": false, c.worktree + "-2/file": false, c.worktree + "/relative": false,
		c.main + "/.git/hooks/pre-commit": false, shells + "/x": false,
	}
	if _, err := os.Stat(c.main + "/.GIT"); err == nil { // the disk ignores case, as macOS does by default
		cases[c.main+"/.git/HOOKS/pre-commit"] = false
		cases[c.root+"/WORKTREE/file"] = true
	}
	blocked := 0
	for path, want := range cases {
		allowed, err := session.CheckWrite(t.Context(), "write", path)
		if err != nil || allowed != want {
			t.Errorf("CheckWrite(%s) = %v, %v, want %v", path, allowed, err, want)
		}
		if !want {
			blocked++
		}
	}
	if len(store.writes) != blocked || store.writes[0].Program != "write" || !store.writes[0].Blocked {
		t.Errorf("listed %+v, want the %d blocked writes", store.writes, blocked)
	}
	if allowed, err := session.CheckWrite(t.Context(), "write", c.worktree+"/loop"); err == nil || allowed {
		t.Errorf("a link to itself: %v, %v, want an error", allowed, err)
	}
}

func TestSession_DoesNotRunWithSettingsItCannotRead(t *testing.T) {
	service := NewService(Deps{Preferences: preferenceStub{err: errors.New("disk")}})
	session := service.OpenSession(Owner{}, t.TempDir())
	if _, err := session.PrepareShell(t.Context()); err == nil {
		t.Error("the command would run")
	}
	if allowed, err := session.CheckWrite(t.Context(), "write", "/x"); err == nil || allowed {
		t.Error("the tool would write")
	}
}

func TestNilSessionLimitsNothing(t *testing.T) {
	session := (*Service)(nil).OpenSession(Owner{}, "/w")
	defer session.Close()
	if shell := session.Shell("/bin/zsh"); shell != "/bin/zsh" {
		t.Errorf("shell = %q", shell)
	}
	if _, err := session.PrepareShell(t.Context()); err != nil {
		t.Error(err)
	}
	if allowed, err := session.CheckWrite(t.Context(), "write", "/x"); err != nil || !allowed {
		t.Errorf("CheckWrite = %v, %v", allowed, err)
	}
}

// A read-only session writes only the shared folders, even with the user's
// limits off, and lists nothing: allowing a folder would not help.
func TestSession_ReadOnly(t *testing.T) {
	c := newCheckout(t)
	shared := t.TempDir()
	store := &memoryStore{}
	service := NewService(Deps{
		Preferences: preferenceStub{value: `{"write":{"mode":"off","folders":["` + c.main + `"]}}`}, Store: store,
		HooksDir: git.NewClient().HooksDir, Folders: []string{shared},
	})
	session := service.OpenReadOnlySession(Owner{Kind: OwnerChat, SessionID: "s"}, c.worktree)
	defer session.Close()
	if !session.ReadOnly() || service.OpenSession(Owner{}, c.worktree).ReadOnly() {
		t.Fatal("ReadOnly does not say how the session was opened")
	}
	for path, want := range map[string]bool{
		c.worktree + "/file": false, c.main + "/file": false, c.main + "/.git/config": false,
		shared + "/file": true, "/dev/null": true,
	} {
		if allowed, err := session.CheckWrite(t.Context(), "write", path); err != nil || allowed != want {
			t.Errorf("CheckWrite(%s) = %v, %v, want %v", path, allowed, err, want)
		}
	}
	if len(store.writes) != 0 {
		t.Errorf("listed %+v", store.writes)
	}
	if _, err := session.PrepareShell(t.Context()); err == nil { // Shell was not called
		t.Error("a command would run without the sandbox")
	}
}
