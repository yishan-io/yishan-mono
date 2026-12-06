package command

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/platform/shellenv"
)

// ErrBinaryNotFound is returned by Resolve when
// the agent binary cannot be located on the system. Callers should treat this
// as a configuration issue (agent not installed) and skip gracefully.
var ErrBinaryNotFound = errors.New("agent binary not found in PATH")

// Spec holds a bare agent CLI invocation: the binary name, its arguments,
// and any extra environment variables the agent needs for isolated execution.
type Spec struct {
	Binary   string
	Args     []string
	ExtraEnv []string
}

// Resolved extends Spec with a fully resolved binary path and the
// augmented environment required for exec. Always use Resolve when
// executing agent CLIs — never exec the bare Binary field directly.
type Resolved struct {
	Spec
	// ResolvedBinary is the absolute path to the executable on disk.
	ResolvedBinary string
	// Env is the augmented environment (daemon env + login-shell PATH additions)
	// that must be set on exec.Cmd.Env so the subprocess inherits the full PATH.
	Env []string
}

// Request is one non-interactive agent prompt.
type Request struct {
	AgentKind string
	Prompt    string
	Model     string
	// SessionID names the session Claude Code saves the run under, so it can
	// be resumed; empty keeps none. Other agents keep no session.
	SessionID string
}

// agentSpec describes how to run an agent once, non-interactively: nobody is
// there to answer it, and no session is kept in the agent's own history
// unless the request names one.
type agentSpec struct {
	binary string
	args   func(req Request) []string
	env    func() []string
}

var agentSpecs = map[string]agentSpec{
	"":                 {binary: "opencode", args: openCodeArgs, env: openCodeEnv},
	agentkind.OpenCode: {binary: "opencode", args: openCodeArgs, env: openCodeEnv},
	agentkind.Claude:   {binary: "claude", args: claudeArgs},
	agentkind.Codex:    {binary: "codex", args: promptArgs([]string{"exec"}, "--ephemeral")},
	agentkind.Pi:       {binary: "pi", args: promptArgs([]string{"-p"}, "--no-session")},
	agentkind.Gemini:   {binary: "gemini", args: promptArgs([]string{"run", "--prompt"})},
	agentkind.Copilot:  {binary: "copilot", args: promptArgs([]string{"run", "--prompt"})},
	agentkind.Cursor:   {binary: "cursor", args: promptArgs([]string{"run", "--prompt"})},
	"cursor-agent":     {binary: "cursor", args: promptArgs([]string{"run", "--prompt"})},
}

// promptArgs builds `<promptFlags...> <prompt> --model <model> <trailing...>`,
// leaving out the prompt and model parts when they are empty.
func promptArgs(promptFlags []string, trailing ...string) func(req Request) []string {
	return func(req Request) []string {
		var args []string
		if req.Prompt != "" {
			args = append(append(args, promptFlags...), req.Prompt)
		}
		if req.Model != "" {
			args = append(args, "--model", req.Model)
		}
		return append(args, trailing...)
	}
}

// claudeArgs runs Claude Code in print mode. It asks for no permissions, as
// nobody is there to grant them, and keeps the session only when the request
// names one.
func claudeArgs(req Request) []string {
	args := promptArgs([]string{"-p"}, "--permission-mode", "bypassPermissions")(req)
	if req.SessionID == "" {
		return append(args, "--no-session-persistence")
	}
	return append(args, "--session-id", req.SessionID)
}

func openCodeArgs(req Request) []string {
	var args []string
	if req.Model != "" {
		args = append(args, "-m", req.Model)
	}
	if req.Prompt != "" {
		args = append(args, "run", req.Prompt)
	}
	return args
}

// openCodeEnv points OPENCODE_DB at a throwaway temp file so background runs
// stay out of the user's session history. The daemon's own reader still opens
// the real DB directly.
func openCodeEnv() []string {
	f, err := os.CreateTemp("", "opencode-summarize-*.db")
	if err != nil {
		return nil
	}
	_ = f.Close()
	return []string{"OPENCODE_DB=" + f.Name()}
}

func buildCommand(req Request) (Spec, error) {
	spec, ok := agentSpecs[req.AgentKind]
	if !ok {
		return Spec{}, fmt.Errorf("unsupported agent kind: %s", req.AgentKind)
	}
	cmd := Spec{Binary: spec.binary, Args: spec.args(req)}
	if spec.env != nil {
		cmd.ExtraEnv = spec.env()
	}
	return cmd, nil
}

// LoginEnv returns the environment agent binaries run with: the login shell's
// environment merged with the daemon's own (daemon wins on conflicts), then
// PATH-enriched, so provider credentials exported in shell profiles (e.g. AWS_*
// for Amazon Bedrock) reach agents even when the daemon was launched from a GUI
// context with a minimal environment.
func LoginEnv() []string {
	base := shellenv.MergeLoginShellEnv(os.Environ())
	return shellenv.ResolveEnvWithUserPath(base, os.Getenv("SHELL"))
}

// Resolve builds a non-interactive agent command and resolves the binary to an
// absolute path using env (LoginEnv in production; tests pass a controlled
// PATH). The returned Resolved.Env must be set on exec.Cmd.Env.
func Resolve(req Request, env []string) (Resolved, error) {
	cmd, err := buildCommand(req)
	if err != nil {
		return Resolved{}, err
	}

	binaryPath := shellenv.ResolveExecutablePathFromEnv(cmd.Binary, env)
	if !filepath.IsAbs(binaryPath) {
		return Resolved{}, fmt.Errorf("%w: %s", ErrBinaryNotFound, cmd.Binary)
	}

	return Resolved{Spec: cmd, ResolvedBinary: binaryPath, Env: env}, nil
}
