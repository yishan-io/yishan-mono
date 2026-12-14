package sandbox

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/rs/zerolog/log"
)

// shellScript is a program that stands in for a session's shell and is
// rewritten before each command. Its folder is never writable in the
// sandbox. The zero value has no script and does nothing.
type shellScript struct {
	path  string
	shell string // the shell it starts
}

// refuse makes every command fail until the script is prepared.
func (s shellScript) refuse() error {
	return s.write("echo 'Yishan did not prepare this command.' >&2\nexit 126\n")
}

// run lets the script start the shell with env added to its environment, and
// under a sandbox with the profile's args unless they are nil.
func (s shellScript) run(env, args []string) error {
	var body strings.Builder
	for _, entry := range env {
		body.WriteString("export " + quoteAll(entry) + "\n")
	}
	command := []string{s.shell}
	if args != nil {
		command = append(append([]string{sandboxExec}, args...), s.shell)
	}
	body.WriteString("exec " + quoteAll(command...) + " \"$@\"\n")
	return s.write(body.String())
}

// write replaces the script in one step: another command of the session may
// be starting.
func (s shellScript) write(body string) error {
	if s.path == "" {
		return nil
	}
	dir := filepath.Dir(s.path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("create the folder of the session's shell: %w", err)
	}
	file, err := os.CreateTemp(dir, filepath.Base(s.path)+".*")
	if err != nil {
		return fmt.Errorf("create the session's shell: %w", err)
	}
	defer os.Remove(file.Name()) // gone already after the rename
	_, err = file.WriteString("#!/bin/sh\n" + body)
	if err = errors.Join(err, file.Chmod(0o700), file.Close()); err != nil {
		return fmt.Errorf("write the session's shell: %w", err)
	}
	if err := os.Rename(file.Name(), s.path); err != nil {
		return fmt.Errorf("replace the session's shell: %w", err)
	}
	return nil
}

func (s shellScript) remove() {
	if s.path == "" {
		return
	}
	if err := os.Remove(s.path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		log.Warn().Err(err).Msg("sandbox: remove a session's shell")
	}
}

// quoteAll quotes words for sh.
func quoteAll(words ...string) string {
	quoted := make([]string, len(words))
	for i, word := range words {
		quoted[i] = "'" + strings.ReplaceAll(word, "'", `'\''`) + "'"
	}
	return strings.Join(quoted, " ")
}
