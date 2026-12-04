package home

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

// TestDispatchSkillListEmptyOnCleanHome verifies skill.list returns no skills
// when no pi source dirs and no registry exist yet.
func TestSkillListEmptyOnCleanHome(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")

	handler := skillRPC(nil)
	result, err := handler.List(context.Background())
	if err != nil {
		t.Fatalf("SkillList: %v", err)
	}
	skills := result.Skills
	if len(skills) != 0 {
		t.Fatalf("expected no skills on clean home, got %#v", skills)
	}
}

func TestSkillAdd_MissingSource(t *testing.T) {
	handler := skillRPC(nil)
	_, err := handler.Add(context.Background(), rpc.SkillSourceParams{})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestSkillUpdate_MissingName(t *testing.T) {
	handler := skillRPC(nil)
	_, err := handler.Update(context.Background(), rpc.SkillNameParams{})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestSkillRemove_InvalidName(t *testing.T) {
	handler := skillRPC(nil)
	_, err := handler.Remove(context.Background(), rpc.SkillNameParams{Name: "../evil"})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestSkillRemove_OfficialSkillRejected(t *testing.T) {
	withOfficialPackageSkillHome(t)
	handler := skillRPC(nil)
	_, err := handler.Remove(context.Background(), rpc.SkillNameParams{Name: "starting-task"})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestSkillUpdate_OfficialSkillRejected(t *testing.T) {
	withOfficialPackageSkillHome(t)
	handler := skillRPC(nil)
	_, err := handler.Update(context.Background(), rpc.SkillNameParams{Name: "starting-task"})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

// withOfficialPackageSkillHome lays out a temp pi home with an official
// @yishan-io package skill so the lifecycle guards can classify it.
func withOfficialPackageSkillHome(t *testing.T) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	homeDir, _ := os.UserHomeDir()
	agentDir := filepath.Join(homeDir, ".yishan", "pi", "agent")
	skillDir := filepath.Join(agentDir, "npm", "node_modules", "@yishan-io", "pi-task", "skills", "starting-task")
	if err := os.MkdirAll(skillDir, 0o755); err != nil {
		t.Fatalf("create package skill dir: %v", err)
	}
	pkgJSON := []byte(`{"name":"@yishan-io/pi-task","version":"1.0.0","pi":{"skills":["./skills"]}}`)
	if err := os.WriteFile(
		filepath.Join(agentDir, "npm", "node_modules", "@yishan-io", "pi-task", "package.json"),
		pkgJSON,
		0o644,
	); err != nil {
		t.Fatalf("write package.json: %v", err)
	}
	if err := os.WriteFile(
		filepath.Join(agentDir, "settings.json"),
		[]byte(`{"packages":["npm:@yishan-io/pi-task"]}`),
		0o644,
	); err != nil {
		t.Fatalf("write settings.json: %v", err)
	}
	if err := os.WriteFile(
		filepath.Join(skillDir, "SKILL.md"),
		[]byte("---\nname: starting-task\ndescription: Start tasks\n---\n"),
		0o644,
	); err != nil {
		t.Fatalf("write SKILL.md: %v", err)
	}
}

func TestSkillRemove_MissingName(t *testing.T) {
	handler := skillRPC(nil)
	_, err := handler.Remove(context.Background(), rpc.SkillNameParams{})
	assertRPCErrorCode(t, err, rpc.CodeInvalidParams)
}

func TestSkillRPCRegistration(t *testing.T) {
	router := rpc.NewRouter()
	registerSkillRPC(router)
	got := make(map[string]bool)
	for _, method := range router.Methods() {
		got[method.Name] = true
	}
	for _, name := range []string{rpc.MethodSkillList, rpc.MethodSkillDetail, rpc.MethodSkillAdd,
		rpc.MethodSkillRemove, rpc.MethodSkillUpdate, rpc.MethodSkillUpdateAll} {
		if !got[name] {
			t.Errorf("missing RPC method %s", name)
		}
	}
}
