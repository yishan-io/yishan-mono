package sandbox

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// fakeSSH prints the arguments Git gives it.
func fakeSSH(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "ssh tool")
	script := "#!/bin/sh\nfor arg; do echo \"arg:$arg\" >&2; done\nexit 1\n"
	if err := os.WriteFile(path, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return path
}

// gitOverSSH runs a Git command that needs SSH, as a command of the launch.
func gitOverSSH(t *testing.T, service *Service, dir string, env []string) string {
	t.Helper()
	command, err := service.Prepare(t.Context(), Launch{
		Owner: Owner{Kind: OwnerChat, SessionID: "s"}, WorkspacePath: dir, Binary: "git", Env: env,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer command.Release()
	cmd := exec.Command("git", "ls-remote", "git@example.test:me/repo.git")
	cmd.Dir, cmd.Env = dir, append(env, command.Env...)
	out, _ := cmd.CombinedOutput() // the fake SSH always fails
	return string(out)
}

func TestGitSSHCommand_KeepsTheUsersCommand(t *testing.T) {
	ssh := fakeSSH(t)
	quoted := quoteAll(ssh)
	proxyOption := `arg:ProxyCommand='/opt/100%% it'\''s/yishan' 'connect' %h %p`
	cases := []struct {
		name, variable, config string
		want                   []string
	}{
		{name: "GIT_SSH_COMMAND", variable: "GIT_SSH_COMMAND=" + quoted + " -i 'my key'", config: "false",
			want: []string{"arg:-i\narg:my key\narg:-F\n"}},
		{name: "core.sshCommand", config: quoted + " -v", want: []string{"arg:-v\narg:-F\n"}},
		{name: "GIT_SSH", variable: "GIT_SSH=" + ssh, want: []string{"arg:-F\n"}},
		{name: "a configuration file of its own", config: quoted + " -F /my/config",
			want: []string{"arg:-F\narg:/my/config\n", "arg:-o\n" + proxyOption + "\n"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c := newCheckout(t)
			service := newNetworkService(t, `{"network":{"mode":"record"}}`)
			if tc.config != "" {
				runGit(t, c.main, "config", "core.sshCommand", tc.config)
			}
			env := gitEnv()
			if tc.variable != "" {
				env = append(env, tc.variable)
			}
			out := gitOverSSH(t, service, c.worktree, env)
			for _, want := range append(tc.want, "arg:git@example.test\n") {
				if !strings.Contains(out, want) {
					t.Errorf("output:\n%s\nwant %q in it", out, want)
				}
			}
		})
	}
}

// sshSettings is what SSH uses for host, from the configuration of a launch.
func sshSettings(t *testing.T, config, host string) string {
	t.Helper()
	out, err := exec.Command("ssh", "-G", "-F", config, host).CombinedOutput()
	if err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	return string(out)
}

func TestSSHConfig_IsOnlyAFallback(t *testing.T) {
	if _, err := exec.LookPath("ssh"); err != nil {
		t.Skip("needs ssh")
	}
	service := newNetworkService(t, "")
	ssh, err := service.gitSSHCommand(
		t.Context(),
		Launch{WorkspacePath: t.TempDir(), Env: []string{"GIT_SSH_COMMAND=ssh"}},
	)
	path := filepath.Join(service.deps.ShellDir, sshConfigName)
	if err != nil || ssh != "ssh -F "+quoteAll(path) {
		t.Fatalf("got %q, %v", ssh, err)
	}
	if got := sshSettings(t, path, "example.test"); !strings.Contains(got, "\nproxycommand '/opt/100%") {
		t.Errorf("a plain host does not use the proxy:\n%s", got)
	}
	// The user's configuration, in place of the one in the home folder.
	user := filepath.Join(t.TempDir(), "config")
	own := "Host own\n  ProxyCommand my-tunnel %h\nHost behind\n  ProxyJump bastion\n"
	if err := os.WriteFile(user, []byte(own), 0o600); err != nil {
		t.Fatal(err)
	}
	config, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	config = []byte(strings.Replace(string(config), "~/.ssh/config", user, 1))
	if err := os.WriteFile(path, config, 0o600); err != nil {
		t.Fatal(err)
	}
	for host, want := range map[string]string{"own": "proxycommand my-tunnel", "behind": "proxyjump bastion"} {
		got := sshSettings(t, path, host)
		if !strings.Contains(got, "\n"+want) || strings.Contains(got, "yishan") {
			t.Errorf("%s: want %q only:\n%s", host, want, got)
		}
	}
}
