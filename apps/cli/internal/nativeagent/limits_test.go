package nativeagent

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Pi-in-Go/PiG/ai"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/delegation"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/sandbox"
)

// limitSettings are the stored sandbox settings, which a test may change.
type limitSettings struct {
	mu    sync.Mutex
	value string
}

func (l *limitSettings) setMode(mode string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.value = `{"write":{"mode":"` + mode + `"}}`
}

func (l *limitSettings) Get(context.Context, string, string) (preferences.Preference, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return preferences.Preference{Found: true, Value: json.RawMessage(l.value)}, nil
}

func (l *limitSettings) Set(
	context.Context, string, string, json.RawMessage, bool,
) (preferences.Preference, error) {
	panic("the agent changed the write limits")
}

// listedWrites keeps the writes outside the limits.
type listedWrites struct {
	mu     sync.Mutex
	writes []sandbox.Write
}

func (l *listedWrites) Add(_ context.Context, writes []sandbox.Write) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.writes = append(l.writes, writes...)
	return nil
}

func (l *listedWrites) List(context.Context, sandbox.ListWritesParams) ([]sandbox.Write, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return append([]sandbox.Write{}, l.writes...), nil
}

func (l *listedWrites) Clear(context.Context, string) error { return nil }

func (l *listedWrites) Dismiss(context.Context, string, string) error { return nil }

// limited is an agent whose writes are limited to its workspaces. No shared
// folder is allowed, as test folders are in the temporary folder.
type limited struct {
	*fixture
	settings *limitSettings
	listed   *listedWrites
	shells   string
	outside  string
}

func newLimited(t *testing.T, mode string) limited {
	t.Helper()
	l := limited{fixture: newFixture(t), settings: &limitSettings{}, listed: &listedWrites{}}
	l.settings.setMode(mode)
	l.shells = filepath.Join(l.root, "shells")
	l.outside = l.workspace(t, "outside")
	service := sandbox.NewService(sandbox.Deps{
		Preferences: l.settings, Store: l.listed, HooksDir: git.NewClient().HooksDir,
		Folders: []string{}, ShellDir: l.shells,
	})
	if status, _ := service.Status(t.Context()); !status.Supported {
		t.Skip("needs macOS")
	}
	t.Cleanup(service.Close)
	l.agent.opts.Sandbox = service
	return l
}

func (l limited) start(t *testing.T, id string, steps ...ai.FauxResponseStep) *session.Session {
	t.Helper()
	return l.open(t, id, l.workspace(t, id), l.fauxModel(t, steps...))
}

// results are the texts of the session's tool results, oldest first.
func results(t *testing.T, s *session.Session) []string {
	t.Helper()
	page, err := s.Messages(t.Context(), "", 0)
	mustNoErr(t, err)
	var texts []string
	for _, message := range page.Messages {
		if message.Role == conversation.RoleToolResult {
			texts = append(texts, conversation.TextOf(&message))
		}
	}
	return texts
}

func exists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

func bash(command string) ai.FauxResponseStep {
	return callTool("bash", map[string]any{"command": command})
}

func write(path string) ai.FauxResponseStep {
	return callTool("write", map[string]any{"path": path, "content": "x"})
}

func TestWriteLimits_Shell(t *testing.T) {
	for mode, wantOutside := range map[string]bool{"off": true, "record": true, "enforce": false} {
		t.Run(mode, func(t *testing.T) {
			l := newLimited(t, mode)
			out := l.outside
			command := strings.ReplaceAll(`echo a > in; echo a > 'OUT/redirect'; /bin/sh -c "touch 'OUT/child'"; `+
				`/usr/bin/perl -e 'open(F, ">", $ARGV[0])' 'OUT/script'; echo done`, "OUT", out)
			s := l.start(t, "s1", bash(command), reply("ok"))
			promptAndWait(t, s, "go")
			if !exists(filepath.Join(l.root, "ws", "s1", "in")) {
				t.Errorf("the write in the workspace failed: %v", results(t, s))
			}
			for _, name := range []string{"redirect", "child", "script"} {
				if exists(filepath.Join(out, name)) != wantOutside {
					t.Errorf("%s: want written = %v", name, wantOutside)
				}
			}
			result := results(t, s)[0]
			if !strings.Contains(result, "done") || strings.Contains(result, "Settings > Agent Limits") == wantOutside {
				t.Errorf("result = %q, want the reason only for blocked writes", result)
			}
		})
	}
}

// A path can leave the workspace in several ways, all to the same folder.
func TestWriteLimits_FileTools(t *testing.T) {
	for mode, wantOutside := range map[string]bool{"off": true, "record": true, "enforce": false} {
		t.Run(mode, func(t *testing.T) {
			l := newLimited(t, mode)
			t.Setenv("HOME", l.outside)
			ws := l.workspace(t, "s1")
			mustNoErr(t, os.Symlink(l.outside, filepath.Join(ws, "link")))
			mustNoErr(t, os.Symlink(filepath.Join(l.outside, "dangling"), filepath.Join(ws, "missing")))
			mustNoErr(t, os.WriteFile(filepath.Join(l.outside, "edited"), []byte("old"), 0o644))
			s := l.start(t, "s1",
				write("new/folder/in"), write("../outside/up"), write(l.outside+"/new/folder/file"),
				write("link/linked"), write("missing"), write("~/home"), write("@"+l.outside+"/at"),
				write("file://"+l.outside+"/a%20url"),
				callTool("edit", map[string]any{
					"path": "link/edited", "edits": []map[string]any{{"oldText": "old", "newText": "new"}},
				}), reply("ok"))
			promptAndWait(t, s, "go")
			if !exists(filepath.Join(ws, "new/folder/in")) {
				t.Errorf("the write in the workspace failed: %v", results(t, s))
			}
			for _, name := range []string{"up", "new/folder/file", "linked", "dangling", "home", "at", "a url"} {
				if exists(filepath.Join(l.outside, name)) != wantOutside {
					t.Errorf("%s: want written = %v", name, wantOutside)
				}
			}
			edited, err := os.ReadFile(filepath.Join(l.outside, "edited"))
			if mustNoErr(t, err); (string(edited) == "new") != wantOutside {
				t.Errorf("edited = %q, want changed = %v", edited, wantOutside)
			}
			for _, result := range results(t, s)[1:] {
				if strings.Contains(result, "Yishan blocked the write to /") == wantOutside {
					t.Errorf("result = %q, want the reason only for a blocked write", result)
				}
			}
			l.checkListed(t, mode, 8)
		})
	}
}

func (l limited) checkListed(t *testing.T, mode string, want int) {
	t.Helper()
	writes, _ := l.listed.List(t.Context(), sandbox.ListWritesParams{})
	if mode == "off" {
		want = 0
	}
	if len(writes) != want {
		t.Fatalf("listed %+v, want %d writes", writes, want)
	}
	for _, listed := range writes {
		if listed.Blocked != (mode == "enforce") || listed.SessionID != "s1" ||
			listed.Program != "write" && listed.Program != "edit" {
			t.Errorf("listed %+v", listed)
		}
	}
}

func TestWriteLimits_AChangedSettingAppliesToTheNextCommand(t *testing.T) {
	l := newLimited(t, "off")
	s := l.start(t, "s1", bash("touch '"+l.outside+"/1'"), reply("ok"), bash("touch '"+l.outside+"/2'"), reply("ok"),
		bash("touch '"+l.outside+"/3'"), reply("ok"))
	for i, mode := range []string{"off", "enforce", "off"} {
		l.settings.setMode(mode)
		promptAndWait(t, s, "go")
		if name := string(rune('1' + i)); exists(filepath.Join(l.outside, name)) != (mode == "off") {
			t.Errorf("command %s ran with other limits than %s", name, mode)
		}
	}
	s.Stop()
	if left, err := os.ReadDir(l.shells); err != nil || len(left) != 0 {
		t.Errorf("shells left after the session: %v, %v", left, err)
	}
}

func TestWriteLimits_TwoSessionsAtOnce(t *testing.T) {
	l := newLimited(t, "enforce")
	wsA, wsB := l.workspace(t, "a"), l.workspace(t, "b")
	script := "for i in 1 2 3 4 5; do touch '" + wsA + "/'$0$i '" + wsB + "/'$0$i; sleep 0.05; done"
	named := func(name string) ai.FauxResponseStep { return bash(strings.ReplaceAll(script, "$0", name)) }
	a := l.start(t, "a", named("fromA"), reply("ok"))
	b := l.start(t, "b", named("fromB"), reply("ok"))
	var wg sync.WaitGroup
	wg.Go(func() { promptAndWait(t, a, "go") })
	wg.Go(func() { promptAndWait(t, b, "go") })
	wg.Wait()
	for path, want := range map[string]bool{
		wsA + "/fromA5": true, wsB + "/fromA5": false, wsB + "/fromB5": true, wsA + "/fromB5": false,
	} {
		if exists(path) != want {
			t.Errorf("%s: want written = %v", path, want)
		}
	}
}

type oneRole struct{ role.Role }

func (r oneRole) Get(string) (role.Role, error) { return r.Role, nil }
func (r oneRole) List() (role.Listing, error)   { return role.Listing{Roles: []role.Role{r.Role}}, nil }

// The parent works in a folder of its workspace, and so does its subagent:
// both may write the whole workspace, and nothing else.
func TestWriteLimits_SubagentsHaveTheirParents(t *testing.T) {
	l := newLimited(t, "enforce")
	worker := role.Role{Name: "worker", Prompt: "Work.", Tools: []string{"bash", "write"}, Access: role.AccessWrite}
	runner := delegation.NewRunner(delegation.Deps{
		Sessions: delegation.AgentOpener{Agent: l.agent}, Roles: oneRole{worker},
	})
	t.Cleanup(runner.Shutdown)
	ws := l.workspace(t, "parent")
	model := l.fauxModel(t, callTool("Agent", map[string]any{"agent": "worker", "prompt": "write"}),
		write("../byTool"), write(l.outside+"/byTool"),
		bash("touch ../byShell '"+l.outside+"/byShell'"), reply("child ok"), reply("ok"))
	parent, err := l.agent.Open(t.Context(), session.OpenOptions{
		SessionID: "parent", CWD: l.workspace(t, "parent/sub"), Model: model, SelfExtensions: runner.Extensions,
		Scope: scope.Scope{WorkspaceID: "w", WorkspacePath: ws},
	})
	mustNoErr(t, err)
	promptAndWait(t, parent, "go")
	for _, name := range []string{"byTool", "byShell"} {
		if !exists(filepath.Join(ws, name)) || exists(filepath.Join(l.outside, name)) {
			t.Errorf("%s: want it in the parent's workspace only; results %v", name, results(t, parent))
		}
	}
}

// A sandbox that cannot start stops the command in enforce mode, and is told
// about once in record mode.
func TestWriteLimits_WhenTheSandboxCannotStart(t *testing.T) {
	for mode, wantRun := range map[string]bool{"record": true, "enforce": false} {
		t.Run(mode, func(t *testing.T) {
			l := newLimited(t, mode)
			link := filepath.Join(l.root, "ws", "loop")
			mustNoErr(t, os.Symlink(link, link)) // a workspace whose path cannot be resolved
			s, err := l.agent.Open(t.Context(), session.OpenOptions{
				SessionID: "s1", CWD: l.workspace(t, "s1"), Scope: scope.Scope{WorkspacePath: link},
				Model: l.fauxModel(t, bash("touch ran"), bash("echo again"), reply("ok")),
			})
			mustNoErr(t, err)
			promptAndWait(t, s, "go")
			got := results(t, s)
			if exists(filepath.Join(l.root, "ws", "s1", "ran")) != wantRun {
				t.Errorf("want the command run = %v; results %q", wantRun, got)
			}
			if wantRun && (!strings.Contains(got[0], "not recorded") || strings.Contains(got[1], "not recorded")) {
				t.Errorf("results = %q, want one notice", got)
			}
			if !wantRun && !strings.Contains(got[0], "the command did not run") {
				t.Errorf("results = %q, want the reason", got)
			}
		})
	}
}

// The wrapper keeps the command's environment, and its whole process tree
// ends with a timeout or a cancel.
func TestWriteLimits_CommandsRunAsBefore(t *testing.T) {
	env := bash("env | grep -v ^_= | sort; pwd; echo $0 $BASH; exit 3")
	// output is the command's lines, with the test's own folder left out.
	output := func(f *fixture, s *session.Session) []string {
		promptAndWait(t, s, "go")
		return strings.Split(strings.ReplaceAll(results(t, s)[0], f.root, "ROOT"), "\n")
	}
	plain := newFixture(t)
	want := output(plain, plain.open(t, "s1", plain.workspace(t, "s1"), plain.fauxModel(t, env, reply("ok"))))

	l := newLimited(t, "enforce")
	late := "(sleep 1.5; touch late) & echo started; sleep 5"
	s := l.start(t, "s1", env, reply("ok"),
		callTool("bash", map[string]any{"command": late, "timeout": 1}), reply("ok"), bash(late), reply("ok"))
	got := output(l.fixture, s)
	if len(got) != len(want) {
		t.Fatalf("got %d lines, want %d", len(got), len(want))
	}
	for i := range got {
		if got[i] != want[i] && !strings.HasPrefix(got[i], "PI_SESSION_FILE=") { // has the time in its name
			t.Errorf("limited %q, plain %q", got[i], want[i])
		}
	}
	promptAndWait(t, s, "time out")
	if got := results(t, s)[1]; !strings.Contains(got, "started") || !strings.Contains(got, "timed out") {
		t.Errorf("result = %q, want the output and the timeout", got)
	}
	_, err := s.Prompt(t.Context(), "cancel", session.PromptOptions{})
	mustNoErr(t, err)
	time.Sleep(500 * time.Millisecond)
	mustNoErr(t, s.Abort(t.Context()))
	time.Sleep(1500 * time.Millisecond)
	if exists(filepath.Join(l.workspace(t, "s1"), "late")) {
		t.Error("a child of the command outlived it")
	}
}

// A child of a read-only role may not change the workspace, even when the
// user's write limits are off; another child may.
func TestWriteLimits_ReadOnlyChild(t *testing.T) {
	for _, readOnly := range []bool{true, false} {
		t.Run(map[bool]string{true: "read", false: "write"}[readOnly], func(t *testing.T) {
			l := newLimited(t, "off")
			ws := l.workspace(t, "s1")
			s, err := l.agent.Open(t.Context(), session.OpenOptions{
				SessionID: "s1", CWD: ws, Scope: scope.Scope{WorkspacePath: ws},
				Child: &session.Child{ParentID: "parent", ParentCWD: ws, Role: "reviewer", ReadOnly: readOnly},
				Model: l.fauxModel(t, write("byTool"), bash("touch byShell; echo done"), reply("ok")),
			})
			mustNoErr(t, err)
			promptAndWait(t, s, "go")
			got := results(t, s)
			for _, name := range []string{"byTool", "byShell"} {
				if exists(filepath.Join(ws, name)) == readOnly {
					t.Errorf("%s: want written = %v; results %q", name, !readOnly, got)
				}
			}
			for _, result := range got {
				if strings.Contains(result, "read-only role") != readOnly {
					t.Errorf("result = %q, want the reason only for a read-only child", result)
				}
			}
			if writes, _ := l.listed.List(t.Context(), sandbox.ListWritesParams{}); len(writes) != 0 {
				t.Errorf("listed %+v, want nothing to allow", writes)
			}
		})
	}
}

// Only a role that declares read access runs read-only.
func TestWriteLimits_ReadRolesRunReadOnly(t *testing.T) {
	for access, wantWritten := range map[role.Access]bool{role.AccessRead: false, role.AccessWrite: true, "": true} {
		t.Run(string(access), func(t *testing.T) {
			l := newLimited(t, "off")
			reviewer := role.Role{Name: "reviewer", Prompt: "Review.", Tools: []string{"bash", "write"}, Access: access}
			runner := delegation.NewRunner(delegation.Deps{
				Sessions: delegation.AgentOpener{Agent: l.agent}, Roles: oneRole{reviewer},
			})
			t.Cleanup(runner.Shutdown)
			ws := l.workspace(t, "parent")
			model := l.fauxModel(t, callTool("Agent", map[string]any{"agent": "reviewer", "prompt": "review"}),
				write("byTool"), bash("touch byShell"), reply("child ok"), reply("ok"))
			parent, err := l.agent.Open(t.Context(), session.OpenOptions{
				SessionID: "parent", CWD: ws, Model: model, SelfExtensions: runner.Extensions,
				Scope: scope.Scope{WorkspaceID: "w", WorkspacePath: ws},
			})
			mustNoErr(t, err)
			promptAndWait(t, parent, "go")
			for _, name := range []string{"byTool", "byShell"} {
				if exists(filepath.Join(ws, name)) != wantWritten {
					t.Errorf("%s: want written = %v; results %v", name, wantWritten, results(t, parent))
				}
			}
		})
	}
}
