package nativeagent

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/nativeagent/resource"
	"yishan/apps/cli/internal/nativeagent/session"
)

func TestNewRequiresPaths(t *testing.T) {
	for _, opts := range []Options{{SessionsRoot: "/s"}, {AgentDir: "/a"}} {
		_, err := New(t.Context(), opts)
		var invalid *session.InvalidOptionsError
		if !errors.As(err, &invalid) {
			t.Fatalf("New(%+v) err = %v, want InvalidOptionsError", opts, err)
		}
	}
}

func openFDs() int {
	entries, _ := os.ReadDir("/dev/fd")
	return len(entries)
}

func TestConcurrentSessionsReleaseResources(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("fd accounting reads /dev/fd")
	}
	f := newFixture(t)
	warm := f.open(t, "warmup", f.workspace(t, "warmup"), f.fauxModel(t, reply("ok")))
	promptAndWait(t, warm, "hi")
	warm.Stop()
	baseGoroutines, baseFDs := baselineCounts()

	const sessions = 16
	var wg sync.WaitGroup
	errs := make(chan error, sessions)
	models := make([]session.ModelRef, sessions)
	for i := range sessions {
		models[i] = f.fauxModel(t, callTool("ls", map[string]any{"path": "."}), reply(fmt.Sprintf("done %d", i)))
	}
	for i := range sessions {
		cwd := f.workspace(t, fmt.Sprintf("w%d", i))
		wg.Go(func() { errs <- runToolSession(t, f, i, cwd, models[i]) })
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Error(err)
		}
	}
	goroutines, fds := settledCounts(baseGoroutines, baseFDs)
	if goroutines > baseGoroutines+2 || fds > baseFDs {
		t.Fatalf("leak: goroutines %d -> %d, fds %d -> %d", baseGoroutines, goroutines, baseFDs, fds)
	}
}

// runToolSession runs on its own goroutine, so it reports errors instead of
// failing the test.
func runToolSession(t *testing.T, f *fixture, i int, cwd string, model session.ModelRef) error {
	opened, err := f.agent.Open(
		t.Context(),
		session.OpenOptions{SessionID: fmt.Sprintf("s%d", i), CWD: cwd, Model: model},
	)
	if err != nil {
		return err
	}
	defer opened.Stop()
	if _, err := opened.Prompt(t.Context(), "list files", session.PromptOptions{}); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	if err := opened.WaitForIdle(ctx); err != nil {
		return err
	}
	if got := lastReply(opened); got != fmt.Sprintf("done %d", i) {
		return fmt.Errorf("session %d replied %q", i, got)
	}
	return nil
}

// baselineCounts samples goroutines and fds once lazily started background
// work has settled.
func baselineCounts() (int, int) {
	time.Sleep(200 * time.Millisecond)
	runtime.GC()
	return runtime.NumGoroutine(), openFDs()
}

// settledCounts waits for asynchronous teardown to bring the counts back to
// the baseline, then reports them.
func settledCounts(baseGoroutines, baseFDs int) (int, int) {
	var goroutines, fds int
	for range 50 {
		runtime.GC()
		goroutines, fds = runtime.NumGoroutine(), openFDs()
		if goroutines <= baseGoroutines+2 && fds <= baseFDs {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	return goroutines, fds
}

func TestOpenRejectsDuplicateSessionID(t *testing.T) {
	f := newFixture(t)
	cwd := f.workspace(t, "dup")
	model := f.fauxModel(t, reply("ok"))
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for range 2 {
		wg.Go(func() {
			_, err := f.agent.Open(t.Context(), session.OpenOptions{SessionID: "same", CWD: cwd, Model: model})
			results <- err
		})
	}
	wg.Wait()
	close(results)
	var opened, rejected int
	for err := range results {
		switch {
		case err == nil:
			opened++
		case errors.Is(err, ErrSessionExists):
			rejected++
		default:
			t.Fatalf("unexpected error: %v", err)
		}
	}
	if opened != 1 || rejected != 1 {
		t.Fatalf("opened=%d rejected=%d, want 1 and 1", opened, rejected)
	}
}

func TestCloseStopsOpenSessionsAndRejectsOpen(t *testing.T) {
	f := newFixture(t)
	opened := f.open(t, "a", f.workspace(t, "a"), f.fauxModel(t, reply("ok")))
	f.agent.Close()
	if _, err := opened.Prompt(t.Context(), "hi", session.PromptOptions{}); !errors.Is(err, session.ErrSessionClosed) {
		t.Fatalf("prompt after agent close: %v", err)
	}
	if _, err := f.agent.Open(
		t.Context(),
		session.OpenOptions{SessionID: "b", CWD: f.workspace(t, "b")},
	); !errors.Is(
		err,
		ErrClosed,
	) {
		t.Fatalf("open after agent close: %v", err)
	}
}

func TestSessionWritesNothingOutsideConfiguredDirs(t *testing.T) {
	f := newFixture(t)
	cwd := f.workspace(t, "quiet")
	opened := f.open(t, "q", cwd, f.fauxModel(t, reply("ok")))
	promptAndWait(t, opened, "hi")
	opened.Stop()
	pigPaths := []string{f.pigHome, filepath.Join(cwd, ".pig"), filepath.Join(f.agent.opts.AgentDir, "auth.json")}
	for _, path := range pigPaths {
		if _, err := os.Stat(path); err == nil {
			t.Errorf("the agent created %s", path)
		}
	}
}

func TestStoppedSessionIDCanBeReopened(t *testing.T) {
	f := newFixture(t)
	cwd := f.workspace(t, "reopen")
	model := f.fauxModel(t, reply("ok"))
	f.open(t, "x", cwd, model).Stop()
	f.open(t, "x", cwd, model).Stop()
}

func TestListSessionsSummarisesTranscripts(t *testing.T) {
	f := newFixture(t)
	cwd := f.workspace(t, "history")
	model := f.fauxModel(t, reply("a"), reply("b"))
	older := f.open(t, "older", cwd, model)
	promptAndWait(t, older, "first   question\nspanning lines")
	older.Stop()
	newer := f.open(t, "newer", cwd, model)
	promptAndWait(t, newer, "second question")
	mustNoErr(t, newer.Rename("Refactor plan"))
	newer.Stop()
	past := time.Now().Add(-time.Hour)
	mustNoErr(t, os.Chtimes(older.Path(), past, past))
	mustNoErr(t, os.WriteFile(filepath.Join(f.agent.SessionDirFor(cwd), "notes.txt"), []byte("ignored"), 0o644))

	summaries, err := f.agent.ListSessions(cwd)
	mustNoErr(t, err)
	if len(summaries) != 2 || summaries[0].SessionID != "newer" || summaries[1].SessionID != "older" {
		t.Fatalf("summaries = %+v", summaries)
	}
	if got := summaries[0]; got.Name != "Refactor plan" || got.PreviewText != "second question" ||
		got.Model != model.Provider+"/"+model.ID ||
		got.CWD != cwd ||
		got.Timestamp.IsZero() {
		t.Fatalf("newer summary = %+v", got)
	}
	if got := summaries[1].PreviewText; got != "first question spanning lines" {
		t.Fatalf("preview = %q", got)
	}
	if empty, err := f.agent.ListSessions(f.workspace(t, "never-used")); err != nil || len(empty) != 0 {
		t.Fatalf("empty cwd = %v, %v", empty, err)
	}
}

func TestProvidersAPIKeysAndModels(t *testing.T) {
	f := newFixture(t)
	faux := f.fauxModel(t, reply("ok"))
	models, err := f.agent.Providers().Models(t.Context())
	mustNoErr(t, err)
	if !containsModel(models, faux) {
		t.Fatalf("models = %+v, want the faux model", models)
	}
	mustNoErr(t, f.agent.Providers().SaveAPIKey(t.Context(), "deepseek", "sk-test", map[string]string{"REGION": "x"}))
	if provider := findProvider(t, f.agent, "deepseek"); !provider.Configured || provider.Type != "api_key" {
		t.Fatalf("deepseek after save = %+v", provider)
	}
	credential, err := f.credentials.Read(t.Context(), "deepseek")
	if err != nil || credential == nil || credential.Key != "sk-test" || credential.Env["REGION"] != "x" {
		t.Fatalf("stored credential = %+v, %v", credential, err)
	}
	mustNoErr(t, f.agent.Providers().Remove(t.Context(), "deepseek"))
	if provider := findProvider(t, f.agent, "deepseek"); provider.Type != "" {
		t.Fatalf("deepseek after remove = %+v", provider)
	}
	if err := f.agent.Providers().
		SaveAPIKey(t.Context(), "deepseek", " ", nil); !errors.Is(
		err,
		provider.ErrInvalidAPIKey,
	) {
		t.Fatalf("blank key: %v", err)
	}
}

func containsModel(models []provider.ModelInfo, ref session.ModelRef) bool {
	for _, model := range models {
		if model.Provider == ref.Provider && model.ID == ref.ID {
			return true
		}
	}
	return false
}

func findProvider(t *testing.T, h *Agent, id string) provider.Provider {
	t.Helper()
	providers, err := h.Providers().List(t.Context())
	mustNoErr(t, err)
	for _, provider := range providers {
		if provider.ID == id {
			return provider
		}
	}
	t.Fatalf("provider %s not listed in %+v", id, providers)
	return provider.Provider{}
}

func writeSkill(t *testing.T, dir, name, description string) {
	t.Helper()
	path := filepath.Join(dir, name, "SKILL.md")
	mustNoErr(t, os.MkdirAll(filepath.Dir(path), 0o755))
	content := "---\nname: " + name + "\ndescription: " + description + "\n---\n\nUse the " + name + " procedure.\n"
	mustNoErr(t, os.WriteFile(path, []byte(content), 0o644))
}

// skillWorkspace lays out a repository with skills at its root and in a
// subdirectory, and user skills in the agent home and ~/.agents/skills.
func skillWorkspace(t *testing.T, f *fixture) string {
	t.Helper()
	repo := f.workspace(t, "repo")
	mustNoErr(t, os.MkdirAll(filepath.Join(repo, ".git"), 0o755))
	cwd := filepath.Join(repo, "pkg")
	writeSkill(t, filepath.Join(repo, ".agents", "skills"), "root-skill", "from the repository root")
	writeSkill(t, filepath.Join(cwd, ".agents", "skills"), "shared", "the project copy")
	writeSkill(t, filepath.Join(f.root, "agent", "skills"), "shared", "the user copy")
	writeSkill(t, filepath.Join(f.root, "agent", "skills"), "user-skill", "from the agent home")
	writeSkill(t, filepath.Join(f.root, "home", ".agents", "skills"), "agents-skill", "from ~/.agents/skills")
	// Above the git root: not part of the project.
	writeSkill(t, filepath.Join(f.root, "ws", ".agents", "skills"), "outside", "above the repository")
	return cwd
}

func TestSkillsListsProjectThenUserSkills(t *testing.T) {
	f := newFixture(t)
	cwd := skillWorkspace(t, f)
	skills, err := f.agent.Skills(t.Context(), cwd)
	mustNoErr(t, err)
	got := map[string]resource.SkillInfo{}
	for _, skill := range skills {
		got[skill.Name] = skill
	}
	wantScopes := map[string]resource.SkillScope{
		"root-skill": resource.SkillScopeProject, "shared": resource.SkillScopeProject,
		"user-skill": resource.SkillScopeUser, "agents-skill": resource.SkillScopeUser,
	}
	for name, scope := range wantScopes {
		if got[name].Scope != scope {
			t.Errorf("%s = %+v, want scope %s", name, got[name], scope)
		}
	}
	if got["shared"].Description != "the project copy" {
		t.Errorf("shared = %+v, want the project copy", got["shared"])
	}
	if _, ok := got["outside"]; ok {
		t.Error("a skill above the git root was loaded")
	}
}
