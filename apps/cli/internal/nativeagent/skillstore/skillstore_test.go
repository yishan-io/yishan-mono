package skillstore

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

type fixture struct {
	store    *Store
	agentDir string
	home     string
	calls    [][]string
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	root := t.TempDir()
	f := &fixture{agentDir: filepath.Join(root, "agent"), home: filepath.Join(root, "home")}
	f.store = New(f.agentDir, f.home)
	f.store.runCLI = func(_ context.Context, args ...string) error {
		f.calls = append(f.calls, args)
		return nil
	}
	return f
}

func writeSkill(t *testing.T, dir, name string, extra map[string]string) string {
	t.Helper()
	skillDir := filepath.Join(dir, name)
	files := map[string]string{"SKILL.md": "---\nname: " + name + "\ndescription: The " + name + " skill.\n---\nBody\n"}
	for path, content := range extra {
		files[path] = content
	}
	for path, content := range files {
		full := filepath.Join(skillDir, path)
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return skillDir
}

func (f *fixture) seed(t *testing.T) (global string) {
	t.Helper()
	global = writeSkill(t, filepath.Join(f.home, ".agents", "skills"), "review", map[string]string{"notes/a.md": "A"})
	writeSkill(t, filepath.Join(f.agentDir, "skills"), "mine", nil)
	writeSkill(t, filepath.Join(f.agentDir, "builtin-skills"), "yishan-task", nil)
	return global
}

func TestListsTheUserGlobalAndBuiltinSkillsByName(t *testing.T) {
	f := newFixture(t)
	f.seed(t)

	got, err := f.store.List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	kinds := map[string]Kind{}
	for _, skill := range got.Skills {
		kinds[skill.Name] = skill.Kind
	}
	want := map[string]Kind{"mine": KindUser, "review": KindGlobal, "yishan-task": KindBuiltin}
	if !reflect.DeepEqual(kinds, want) {
		t.Fatalf("kinds = %v, want %v", kinds, want)
	}
	if got.Skills[0].Name != "mine" || got.Skills[0].Description != "The mine skill." {
		t.Fatalf("first skill = %+v, want mine with its description", got.Skills[0])
	}
}

func TestDetailReadsTheSkillsFiles(t *testing.T) {
	f := newFixture(t)
	f.seed(t)

	detail, err := f.store.Detail(context.Background(), rpc.SkillNameParams{Name: "review"})
	if err != nil {
		t.Fatal(err)
	}
	if len(detail.Files) != 2 || detail.Files["notes/a.md"] != "A" {
		t.Fatalf("files = %v, want SKILL.md and notes/a.md", detail.Files)
	}
	if _, err := f.store.Detail(context.Background(), rpc.SkillNameParams{Name: "gone"}); err == nil {
		t.Fatal("an unknown skill has a detail")
	}
}

func TestAddAndUpdateRunTheSkillsCLIGlobally(t *testing.T) {
	f := newFixture(t)
	f.seed(t)
	ctx := context.Background()

	if _, err := f.store.Add(ctx, rpc.SkillSourceParams{Source: " owner/repo "}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.store.Update(ctx, rpc.SkillNameParams{Name: "review"}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.store.UpdateAll(ctx); err != nil {
		t.Fatal(err)
	}
	want := [][]string{
		{"add", "owner/repo", "--global", "--yes"},
		{"update", "review", "--global", "--yes"},
		{"update", "--global", "--yes"},
	}
	if !reflect.DeepEqual(f.calls, want) {
		t.Fatalf("calls = %v, want %v", f.calls, want)
	}
}

func TestOnlyGlobalSkillsAreUpdatedOrRemoved(t *testing.T) {
	f := newFixture(t)
	f.seed(t)
	ctx := context.Background()

	for _, name := range []string{"mine", "yishan-task"} {
		if _, err := f.store.Update(ctx, rpc.SkillNameParams{Name: name}); err == nil {
			t.Fatalf("%s was updated", name)
		}
		if _, err := f.store.Remove(ctx, rpc.SkillNameParams{Name: name}); err == nil {
			t.Fatalf("%s was removed", name)
		}
	}
	if len(f.calls) != 0 {
		t.Fatalf("the skills CLI ran: %v", f.calls)
	}
}

func TestRemoveDeletesAGlobalSkillTheCLIDidNotInstall(t *testing.T) {
	f := newFixture(t)
	global := f.seed(t)

	if _, err := f.store.Remove(context.Background(), rpc.SkillNameParams{Name: "review"}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(global); !os.IsNotExist(err) {
		t.Fatalf("the skill directory is still there: %v", err)
	}
	if want := [][]string{{"remove", "review", "--global", "--yes"}}; !reflect.DeepEqual(f.calls, want) {
		t.Fatalf("calls = %v, want %v", f.calls, want)
	}
}
