//go:build !windows

package shellenv

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"syscall"
	"time"
)

// execTimeout bounds one command in the login shell; a var so a test can
// shorten it.
var execTimeout = 30 * time.Second

type LoginShell struct {
	cmd   *exec.Cmd
	stdin io.WriteCloser

	mu          sync.Mutex
	buf         []byte
	bufCond     *sync.Cond
	closed      bool
	eof         bool // the shell closed its output: no more is coming
	path        string
	fullEnv     []string
	fullEnvOnce sync.Once
}

func startLoginShell(shellPath string) (*LoginShell, error) {
	resolved := ResolveUserShell(shellPath)
	if resolved == "" {
		return nil, fmt.Errorf("no shell found")
	}

	cmd := exec.Command(resolved, "-li")
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	cmd.Stderr = nil
	return startShell(cmd)
}

// startShell starts cmd as the login shell and reads its PATH.
func startShell(cmd *exec.Cmd) (*LoginShell, error) {
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, fmt.Errorf("stdin pipe: %w", err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, fmt.Errorf("stdout pipe: %w", err)
	}

	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("start login shell: %w", err)
	}

	sh := &LoginShell{
		cmd:   cmd,
		stdin: stdin,
	}
	sh.bufCond = sync.NewCond(&sh.mu)

	go sh.readLoop(stdout)

	sh.exec("unset PROMPT 2>/dev/null; unset RPROMPT 2>/dev/null; PS1='' 2>/dev/null; true")

	pathOutput := sh.exec(`printf '%s' "$PATH"`)
	sh.path = strings.TrimSpace(pathOutput)

	return sh, nil
}

func (s *LoginShell) readLoop(stdout io.ReadCloser) {
	buf := make([]byte, 4096)
	for {
		n, err := stdout.Read(buf)
		if n > 0 {
			s.mu.Lock()
			if !s.closed {
				s.buf = append(s.buf, buf[:n]...)
				s.bufCond.Broadcast()
			}
			s.mu.Unlock()
		}
		if err != nil {
			s.mu.Lock()
			s.eof = true
			s.bufCond.Broadcast()
			s.mu.Unlock()
			return
		}
	}
}

func (s *LoginShell) Path() string {
	return s.path
}

// FullEnv runs env -0 in the login shell and returns the parsed KEY=VALUE
// slice. Null-separated output avoids phantom-entry injection from env vars
// whose values contain newlines. The result is cached after the first call.
// Returns nil when the login shell is unavailable or returns empty output.
func (s *LoginShell) FullEnv() []string {
	s.fullEnvOnce.Do(func() {
		output, err := s.Exec("env -0")
		if err != nil {
			fmt.Fprintf(os.Stderr, "shellenv: FullEnv: exec env -0: %v\n", err)
			return
		}
		if strings.TrimSpace(output) == "" {
			fmt.Fprintf(os.Stderr, "shellenv: FullEnv: env -0 returned empty output\n")
			return
		}
		var result []string
		for _, entry := range strings.Split(output, "\x00") {
			if strings.Contains(entry, "=") {
				result = append(result, entry)
			}
		}
		s.fullEnv = result
	})
	return s.fullEnv
}

func (s *LoginShell) Exec(command string) (string, error) {
	s.mu.Lock()
	closed := s.closed
	s.mu.Unlock()

	if closed {
		return "", fmt.Errorf("login shell is closed")
	}

	return s.exec(command), nil
}

func (s *LoginShell) exec(command string) string {
	marker := fmt.Sprintf("__SH_EXIT_%d__", time.Now().UnixNano())
	if _, err := fmt.Fprintf(s.stdin, "%s\necho %s $?\n", command, marker); err != nil {
		return ""
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	// A shell that hangs or dies prints nothing more, so the wait is woken at
	// the deadline instead of only by output.
	deadline := time.Now().Add(execTimeout)
	timer := time.AfterFunc(execTimeout, func() {
		s.mu.Lock()
		s.bufCond.Broadcast()
		s.mu.Unlock()
	})
	defer timer.Stop()
	for {
		bufStr := string(s.buf)
		idx := strings.Index(bufStr, marker)
		if idx < 0 {
			if s.eof || s.closed || !time.Now().Before(deadline) {
				return ""
			}
			s.bufCond.Wait()
			continue
		}

		output := bufStr[:idx]
		rest := bufStr[idx+len(marker):]

		if nl := strings.IndexByte(rest, '\n'); nl >= 0 {
			s.buf = []byte(rest[nl+1:])
		} else {
			s.buf = s.buf[idx+len(marker):]
		}

		return s.trimTrailingNewline(output)
	}
}

func (s *LoginShell) trimTrailingNewline(output string) string {
	return strings.TrimRight(output, "\n\r")
}

func (s *LoginShell) Close() error {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.closed = true
	s.bufCond.Broadcast()
	s.mu.Unlock()

	if err := s.stdin.Close(); err != nil {
		_ = s.cmd.Process.Kill()
		return err
	}

	done := make(chan error, 1)
	go func() {
		done <- s.cmd.Wait()
	}()
	select {
	case err := <-done:
		return err
	case <-time.After(3 * time.Second):
		_ = s.cmd.Process.Kill()
		return <-done
	}
}

var (
	globalShell     *LoginShell
	globalShellOnce sync.Once
	globalShellErr  error
)

func GetLoginShell() (*LoginShell, error) {
	globalShellOnce.Do(func() {
		globalShell, globalShellErr = startLoginShell(os.Getenv("SHELL"))
	})
	return globalShell, globalShellErr
}

func ShutdownLoginShell() {
	if globalShell != nil {
		globalShell.Close()
	}
}
