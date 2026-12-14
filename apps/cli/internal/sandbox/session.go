package sandbox

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

// defaultShell runs a session's commands unless the agent names another one.
const defaultShell = "/bin/bash"

// Session applies the write limits to an agent that runs inside the daemon.
// The daemon writes to every workspace, so its process cannot be sandboxed:
// the agent's shell commands run in the sandbox, and its file tools ask
// before each write. A nil Session limits nothing.
type Session struct {
	service *Service
	launch  Launch
	// tag marks every command of the session in the system log.
	tag   string
	shell shellScript

	mu      sync.Mutex
	closed  bool
	release func() // ends the recording; nil until a command is recorded
}

// OpenSession starts limiting the writes of one agent session. A subagent
// opens its own with its parent's workspace. Close ends it.
func (s *Service) OpenSession(owner Owner, workspacePath string) *Session {
	if s == nil {
		return nil
	}
	return &Session{
		service: s, launch: Launch{Owner: owner, WorkspacePath: workspacePath}, tag: tagPrefix + uuid.NewString(),
	}
}

// Shell returns the program that runs the session's commands in place of
// shell, the one the agent is set up with; empty is bash. It refuses every
// command until PrepareShell. It returns shell itself where the sandbox does
// not exist; PrepareShell then fails if the user wants writes blocked.
func (s *Session) Shell(shell string) string {
	if s == nil || s.service.deps.ShellDir == "" || !supported() {
		return shell
	}
	script := shellScript{path: filepath.Join(s.service.deps.ShellDir, uuid.NewString()), shell: shell}
	if script.shell == "" {
		script.shell = defaultShell
	}
	if err := script.refuse(); err != nil {
		log.Warn().Err(err).Str("sessionId", s.launch.Owner.SessionID).Msg("sandbox: no shell for the write limits")
		return shell
	}
	s.shell = script
	return script.path
}

// ShellRun is how the next command runs.
type ShellRun struct {
	// Enforced is whether writes outside the allowed folders are blocked.
	Enforced bool
	// Notice says why a recording sandbox is not used; usually empty.
	Notice string
}

// PrepareShell applies the user's settings to the next command. It is called
// before each one, so a changed setting needs no new session. On an error the
// command must not run.
func (s *Session) PrepareShell(ctx context.Context) (ShellRun, error) {
	if s == nil {
		return ShellRun{}, nil
	}
	policy, err := loadPolicy(ctx, s.service.deps.Preferences, s.launch.Owner.ProjectID)
	if err != nil {
		return ShellRun{}, err
	}
	if policy.write.mode == ModeOff {
		return ShellRun{}, s.shell.runPlain()
	}
	err = s.limitShell(ctx, policy.write)
	if err == nil || policy.write.mode == ModeEnforce || ctx.Err() != nil {
		return ShellRun{Enforced: policy.write.mode == ModeEnforce}, err
	}
	log.Warn().Err(err).Str("sessionId", s.launch.Owner.SessionID).Msg("sandbox: not recording writes")
	return ShellRun{Notice: notRecorded(err)}, s.shell.runPlain()
}

func (s *Session) limitShell(ctx context.Context, policy writePolicy) error {
	if s.shell.path == "" {
		return errors.New("the write sandbox is not available for shell commands")
	}
	rules, err := s.service.profile(ctx, s.launch, policy, s.tag)
	if err != nil {
		return fmt.Errorf("prepare the write sandbox: %w", err)
	}
	args := rules.args()
	if err := probe(ctx, args); err != nil {
		return err
	}
	if err := s.shell.runSandboxed(args); err != nil {
		return err
	}
	s.record(ctx)
	return nil
}

// record reads the session's events from the system log from now on.
func (s *Session) record(ctx context.Context) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.release == nil && !s.closed {
		s.release = s.service.recorder.track(ctx, s.tag, s.launch)
	}
}

// CheckWrite asks whether a file tool may write path, which is absolute. A
// write outside the allowed folders is listed under the tool's name; it is
// allowed unless the user wants writes blocked. On an error the tool must not
// write.
func (s *Session) CheckWrite(ctx context.Context, tool, path string) (allowed bool, err error) {
	if s == nil {
		return true, nil
	}
	policy, err := loadPolicy(ctx, s.service.deps.Preferences, s.launch.Owner.ProjectID)
	if err != nil {
		return false, err
	}
	if policy.write.mode == ModeOff {
		return true, nil
	}
	enforced := policy.write.mode == ModeEnforce
	inside, target, err := s.isInside(ctx, policy.write, path)
	if err != nil && !enforced && ctx.Err() == nil {
		log.Warn().Err(err).Str("path", path).Msg("sandbox: not recording a write")
		return true, nil
	}
	if err != nil {
		return false, err
	}
	if inside {
		return true, nil
	}
	s.add(ctx, tool, target, enforced)
	return !enforced, nil
}

// isInside reports whether the limits allow path, and the file it names.
func (s *Session) isInside(ctx context.Context, policy writePolicy, path string) (bool, string, error) {
	target, err := realPath(path)
	if err != nil {
		return false, "", err
	}
	rules, err := s.service.profile(ctx, s.launch, policy, s.tag)
	if err != nil {
		return false, "", fmt.Errorf("read the write limits: %w", err)
	}
	return rules.allows(target), target, nil
}

// add lists a file tool's write. The daemon knows it, so it does not depend
// on the system log, which drops events.
func (s *Session) add(ctx context.Context, tool, path string, blocked bool) {
	if s.service.deps.Store == nil {
		return
	}
	source := tracked{owner: s.launch.Owner}
	write := event{program: tool, path: path, blocked: blocked, count: 1}.toWrite(source)
	write.LastAt = time.Now().UTC()
	if err := s.service.deps.Store.Add(context.WithoutCancel(ctx), []Write{write}); err != nil {
		log.Warn().Err(err).Msg("sandbox: save a file tool's write")
	}
}

// Close removes the session's shell and ends its recording.
func (s *Session) Close() {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = true
	if s.release != nil {
		s.release()
	}
	s.shell.remove()
}
