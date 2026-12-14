package sandbox

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// sshConfigName is the SSH configuration in Deps.ShellDir.
const sshConfigName = "ssh_config"

// ownSSHConfig matches an SSH command that names a configuration file.
var ownSSHConfig = regexp.MustCompile(`\s-[A-Za-z0-9]*F`)

// gitSSHCommand is the user's SSH command for Git, made to connect through
// the proxy. SSH itself knows no proxy variables. It is empty when there is
// no program to connect with.
func (s *Service) gitSSHCommand(ctx context.Context, launch Launch) (string, error) {
	if len(s.deps.ConnectCommand) == 0 {
		return "", nil
	}
	command, err := s.userSSHCommand(ctx, launch)
	if err != nil {
		return "", err
	}
	proxyCommand := strings.ReplaceAll(quoteAll(s.deps.ConnectCommand...), "%", "%%") + " %h %p"
	if s.deps.ShellDir == "" || ownSSHConfig.MatchString(command) {
		return command + " -o " + quoteAll("ProxyCommand="+proxyCommand), nil
	}
	config, err := s.sshConfig(proxyCommand)
	if err != nil {
		return "", err
	}
	return command + " -F " + quoteAll(config), nil
}

// userSSHCommand is what Git would run, in Git's order.
func (s *Service) userSSHCommand(ctx context.Context, launch Launch) (string, error) {
	if command := launch.getenv("GIT_SSH_COMMAND"); command != "" {
		return command, nil
	}
	if s.deps.SSHCommand != nil {
		command, err := s.deps.SSHCommand(ctx, launch.WorkspacePath)
		if err != nil {
			return "", fmt.Errorf("read core.sshCommand: %w", err)
		}
		if command != "" {
			return command, nil
		}
	}
	if program := launch.getenv("GIT_SSH"); program != "" {
		return quoteAll(program), nil
	}
	return "ssh", nil
}

// sshConfig returns the file that adds the proxy to the user's SSH
// configuration. SSH takes the first value it finds, so a ProxyCommand or
// ProxyJump of the user stays; a jump host gets the proxy too.
func (s *Service) sshConfig(proxyCommand string) (string, error) {
	s.sshConfigMu.Lock()
	defer s.sshConfigMu.Unlock()
	path := filepath.Join(s.deps.ShellDir, sshConfigName)
	if _, err := os.Stat(path); err == nil {
		return path, nil
	}
	if err := os.MkdirAll(s.deps.ShellDir, 0o700); err != nil {
		return "", fmt.Errorf("create the folder of the SSH configuration: %w", err)
	}
	config := "Include ~/.ssh/config\nInclude /etc/ssh/ssh_config\nHost *\n  ProxyCommand " + proxyCommand + "\n"
	if err := os.WriteFile(path, []byte(config), 0o600); err != nil {
		return "", fmt.Errorf("write the SSH configuration: %w", err)
	}
	return path, nil
}
