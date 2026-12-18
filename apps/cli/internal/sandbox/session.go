package sandbox

import (
	"context"
	"errors"
	"fmt"
	"net"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/sandbox/netproxy"
)

// defaultShell runs a session's commands unless the agent names another one.
const defaultShell = "/bin/bash"

// Session applies the limits to an agent that runs inside the daemon. The
// daemon writes to every workspace, so its process cannot be sandboxed: the
// agent's shell commands run in the sandbox, and its file and web tools ask
// before each write and request. A nil Session limits nothing.
type Session struct {
	service *Service
	launch  Launch
	// tag marks every command of the session in the system log.
	tag   string
	shell shellScript

	mu      sync.Mutex
	closed  bool
	release func() // ends the recording; nil until a command is recorded
	// network is the session's access to the proxy and env points programs
	// at it; nil until a command needs them.
	network *netproxy.Client
	env     []string
}

// OpenSession starts limiting one agent session. A subagent
// opens its own with its parent's workspace. Close ends it.
func (s *Service) OpenSession(owner Owner, workspacePath string) *Session {
	if s == nil {
		return nil
	}
	return &Session{
		service: s, launch: Launch{Owner: owner, WorkspacePath: workspacePath}, tag: tagPrefix + uuid.NewString(),
	}
}

// OpenReadOnlySession starts limiting an agent session that may not change
// files: its commands and file tools write only the temporary folders and
// caches, whatever the user's write limits are. Its refused writes are not
// listed, as allowing a folder would not let them through. The network limits
// are the user's. A nil Service returns nil, which refuses nothing.
func (s *Service) OpenReadOnlySession(owner Owner, workspacePath string) *Session {
	session := s.OpenSession(owner, workspacePath)
	if session != nil {
		session.launch.ReadOnly = true
	}
	return session
}

// ReadOnly reports whether the session may write only the temporary folders
// and caches.
func (s *Session) ReadOnly() bool { return s != nil && s.launch.ReadOnly }

// policy is the user's limits for the session's project; a read-only session
// has its writes blocked in any case, and no folders of the user's.
func (s *Session) policy(ctx context.Context) (policy, error) {
	policy, err := loadPolicy(ctx, s.service.deps.Preferences, s.launch.Owner.ProjectID)
	if err == nil && s.launch.ReadOnly {
		policy.write = writePolicy{mode: ModeEnforce}
	}
	return policy, err
}

// Shell returns the program that runs the session's commands in place of
// shell, the one the agent is set up with; empty is bash. It refuses every
// command until PrepareShell. It returns shell itself where the sandbox does
// not exist; PrepareShell then fails if the user wants something blocked.
func (s *Session) Shell(shell string) string {
	if s == nil || s.service.deps.ShellDir == "" || !supported() {
		return shell
	}
	script := shellScript{path: filepath.Join(s.service.deps.ShellDir, uuid.NewString()), shell: shell}
	if script.shell == "" {
		script.shell = defaultShell
	}
	if err := script.refuse(); err != nil {
		log.Warn().Err(err).Str("sessionId", s.launch.Owner.SessionID).Msg("sandbox: no shell for the limits")
		return shell
	}
	s.shell = script
	return script.path
}

// ShellRun is how the next command runs.
type ShellRun struct {
	// Blocks is what the command may not do outside the limits.
	Blocks Limits
	// Notice says why writes or domains are not recorded; usually empty.
	Notice string
}

// PrepareShell applies the user's settings to the next command. It is called
// before each one, so a changed setting needs no new session. On an error the
// command must not run.
func (s *Session) PrepareShell(ctx context.Context) (ShellRun, error) {
	if s == nil {
		return ShellRun{}, nil
	}
	policy, err := s.policy(ctx)
	if err != nil {
		return ShellRun{}, err
	}
	run := ShellRun{Blocks: Limits{
		Writes: policy.write.mode == ModeEnforce, Network: policy.network.mode == ModeEnforce,
	}}
	var notices []string
	env, err := s.openNetwork(ctx, policy.network.mode)
	if err != nil {
		if run.Blocks.Network || ctx.Err() != nil {
			return ShellRun{}, err
		}
		notices = append(notices, domainsNotRecorded(s.launch.Owner, err))
	}
	err = s.limitShell(ctx, policy.write, run.Blocks.Network, env)
	if err != nil && policy.write.mode == ModeRecord && ctx.Err() == nil {
		notices = append(notices, writesNotRecorded(s.launch.Owner, err))
		err = s.limitShell(ctx, writePolicy{mode: ModeOff}, run.Blocks.Network, env)
	}
	run.Notice = strings.Join(notices, "\n")
	return run, err
}

// limitShell lets the next command run with env, in the sandbox when a limit
// or the record of the writes needs it.
func (s *Session) limitShell(ctx context.Context, write writePolicy, localNetwork bool, env []string) error {
	if write.mode == ModeOff && !localNetwork {
		return s.shell.run(env, nil)
	}
	if s.shell.path == "" {
		return errNoShell
	}
	args, err := s.service.sandboxArgs(ctx, s.launch, write, localNetwork, s.tag)
	if err != nil {
		return err
	}
	if err := s.shell.run(env, args); err != nil {
		return err
	}
	if write.mode != ModeOff && !s.launch.ReadOnly {
		s.record(ctx)
	}
	return nil
}

var errNoShell = errors.New("the sandbox is not available for shell commands")

// openNetwork returns the environment that points a command at the proxy, or
// nil without a network setting.
func (s *Session) openNetwork(ctx context.Context, mode Mode) ([]string, error) {
	if mode == ModeOff {
		return nil, nil
	}
	if s.shell.path == "" {
		return nil, errNoShell
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil, net.ErrClosed
	}
	if s.network == nil {
		client, env, err := s.service.prepareNetwork(ctx, s.launch, mode)
		if err != nil {
			return nil, err
		}
		s.network, s.env = client, env
	}
	return s.env, nil
}

// CheckDomain asks whether a web tool of the agent may reach host, and lists
// it. On an error the tool must not connect.
func (s *Session) CheckDomain(ctx context.Context, host string) (allowed bool, err error) {
	if s == nil {
		return true, nil
	}
	return s.service.checkDomain(ctx, s.launch.Owner, nil, host)
}

// TakeRefused returns the domains refused to the session's commands since the
// last call.
func (s *Session) TakeRefused() []string {
	if s == nil {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.network.TakeRefused()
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
// allowed unless the user wants writes blocked. A read-only session refuses
// it, and does not list it. On an error the tool must not write.
func (s *Session) CheckWrite(ctx context.Context, tool, path string) (allowed bool, err error) {
	if s == nil {
		return true, nil
	}
	policy, err := s.policy(ctx)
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
	if !s.launch.ReadOnly {
		s.add(ctx, tool, target, enforced)
	}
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
	s.service.recorder.save(context.WithoutCancel(ctx), []Write{write})
}

// Close removes the session's shell, and ends its recording and its network
// connections.
func (s *Session) Close() {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = true
	s.network.Close()
	if s.release != nil {
		s.release()
	}
	s.shell.remove()
}
