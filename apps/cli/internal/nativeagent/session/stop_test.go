package session

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// stuckTool is a native tool that ignores cancellation until released.
func stuckTool(started chan<- struct{}, release <-chan struct{}) extension.InlineExtension {
	return extension.NamedInlineExtension{Name: "stuck", Factory: func(api extension.API) error {
		api.RegisterTool(extension.ToolDefinition{
			Name:        "stuck",
			Label:       "stuck",
			Description: "never returns on its own",
			Parameters:  json.RawMessage(`{"type":"object"}`),
			Execute: func(
				context.Context, string, json.RawMessage, extension.AgentToolUpdateCallback,
			) (extension.AgentToolResult, error) {
				close(started)
				<-release // ignores ctx on purpose
				return extension.AgentToolResult{}, nil
			},
		})
		return nil
	}}
}

func TestStopForcesATurnThatIgnoresCancellation(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	f := newFixture(
		t,
		fixtureOptions{
			stopGrace:  300 * time.Millisecond,
			extensions: []extension.InlineExtension{stuckTool(started, release)},
		},
	)
	session := f.open(
		t,
		"stuck",
		f.workspace(t, "stuck"),
		f.fauxModel(t, 0, callTool("stuck", map[string]any{}), reply("unreached")),
	)
	_, err := session.Prompt(t.Context(), "go", PromptOptions{})
	mustNoErr(t, err)
	<-started
	transcript := session.Path()

	begin := time.Now()
	result := session.Stop()
	if elapsed := time.Since(begin); !result.Forced || elapsed > 2*time.Second {
		t.Fatalf("Stop = %+v after %v, want forced within the grace period", result, elapsed)
	}
	if !session.detached.Load() {
		t.Fatal("forced stop did not detach the turn")
	}
	before := fileSize(t, transcript)
	close(release) // the stuck tool returns late
	time.Sleep(300 * time.Millisecond)
	if after := fileSize(t, transcript); after != before {
		t.Fatalf("late tool result reached the transcript: %d -> %d bytes", before, after)
	}
}

func TestStopEndsABashCommandWithoutForcing(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("uses a POSIX shell and kill -0")
	}
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "bash")
	pidFile := filepath.Join(cwd, "sleep.pid")
	command := "echo $$ > " + pidFile + " && exec sleep 60"
	session := f.open(
		t,
		"bash",
		cwd,
		f.fauxModel(t, 0, callTool("bash", map[string]any{"command": command}), reply("unreached")),
	)
	_, err := session.Prompt(t.Context(), "go", PromptOptions{})
	mustNoErr(t, err)
	pid := waitForPID(t, pidFile)
	if !processAlive(pid) {
		t.Fatalf("sleep (pid %d) is not running", pid)
	}
	if result := session.Stop(); result.Forced {
		t.Fatal("stopping a bash command needed force")
	}
	for range 50 {
		if !processAlive(pid) {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("sleep (pid %d) survived Stop", pid)
}

func TestStopIsIdempotent(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "i", f.workspace(t, "i"), f.fauxModel(t, 0, reply("ok")))
	first, second := session.Stop(), session.Stop()
	if first != second {
		t.Fatalf("second Stop = %+v, want %+v", second, first)
	}
}

func fileSize(t *testing.T, path string) int64 {
	t.Helper()
	info, err := os.Stat(path)
	if os.IsNotExist(err) {
		return 0
	}
	mustNoErr(t, err)
	return info.Size()
}

func waitForPID(t *testing.T, path string) int {
	t.Helper()
	for range 100 {
		if raw, err := os.ReadFile(path); err == nil {
			if pid, err := strconv.Atoi(strings.TrimSpace(string(raw))); err == nil {
				return pid
			}
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("bash never wrote %s", path)
	return 0
}

// processAlive reports whether pid exists (signal 0 checks without sending).
func processAlive(pid int) bool {
	return exec.Command("kill", "-0", strconv.Itoa(pid)).Run() == nil
}
