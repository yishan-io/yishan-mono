package shellenv

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o755); err != nil {
		t.Fatal(err)
	}
}

// fakeHome lays out the parts of a Yishan home the check reads.
func fakeHome(t *testing.T, root string) {
	t.Helper()
	writeFile(t, filepath.Join(root, "lib", "common.sh"), "#!/usr/bin/env bash\n")
	writeFile(t, filepath.Join(root, "bin", "claude"), "#!/usr/bin/env bash\n# yishan wrapper for claude\n")
	writeFile(t, filepath.Join(root, "shell", "zsh", ".zshenv"), zshWrapperMarker+"\n")
}

func TestWithoutInheritedSessionDropsWhatAnotherHomesTerminalSet(t *testing.T) {
	root := t.TempDir()
	release, dev := filepath.Join(root, "release"), filepath.Join(root, "dev")
	fakeHome(t, release)
	fakeHome(t, dev)
	userBin, dotfiles := filepath.Join(root, "user-bin"), filepath.Join(root, "dotfiles")
	path := strings.Join([]string{
		filepath.Join(release, "bin"), filepath.Join(dev, "bin"), userBin, "/usr/bin",
	}, string(os.PathListSeparator))
	env := []string{
		"HOME=" + root, "PATH=" + path, "YISHAN_HOME=" + dev,
		"ZDOTDIR=" + filepath.Join(release, "shell", "zsh"), ManagedRuntimeOrigZdotdirEnvKey + "=" + dotfiles,
		"YISHAN_DAEMON_WS_URL=ws://release", "YISHAN_TAB_ID=t1", "TERM=xterm",
	}

	got := WithoutInheritedSession(env, filepath.Join(dev, "bin"))

	wantPath := strings.Join([]string{filepath.Join(dev, "bin"), userBin, "/usr/bin"}, string(os.PathListSeparator))
	if value, _ := lookup(got, "PATH"); value != wantPath {
		t.Errorf("PATH = %q, want %q", value, wantPath)
	}
	if value, _ := lookup(got, "ZDOTDIR"); value != dotfiles {
		t.Errorf("ZDOTDIR = %q, want the user's own %q", value, dotfiles)
	}
	for _, key := range []string{"YISHAN_DAEMON_WS_URL", "YISHAN_TAB_ID", ManagedRuntimeOrigZdotdirEnvKey} {
		if _, ok := lookup(got, key); ok {
			t.Errorf("%s was kept", key)
		}
	}
	for _, entry := range []string{"HOME=" + root, "YISHAN_HOME=" + dev, "TERM=xterm"} {
		if !slices.Contains(got, entry) {
			t.Errorf("%s was dropped", entry)
		}
	}
}

func TestWithoutInheritedSessionKeepsAPlainEnvironment(t *testing.T) {
	root := t.TempDir()
	env := []string{"HOME=" + root, "PATH=/usr/bin:/bin", "ZDOTDIR=" + filepath.Join(root, "dotfiles")}
	got := WithoutInheritedSession(env, filepath.Join(root, ".yishan", "bin"))
	if !slices.Equal(got, env) {
		t.Fatalf("got %q, want %q", got, env)
	}
	wrapperOnly := []string{
		"HOME=" + root, "ZDOTDIR=" + filepath.Join(root, "w"), ManagedRuntimeOrigZdotdirEnvKey + "=" + root,
	}
	writeFile(t, filepath.Join(root, "w", ".zshenv"), zshWrapperMarker+"\n")
	if _, ok := lookup(WithoutInheritedSession(wrapperOnly, ""), "ZDOTDIR"); ok {
		t.Fatal("a wrapper ZDOTDIR whose original is HOME should be unset")
	}
}
