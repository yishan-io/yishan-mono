package host

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/resource"
)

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
	f := newFixture(t, fixtureOptions{})
	cwd := skillWorkspace(t, f)
	skills, err := f.host.Skills(t.Context(), cwd)
	mustNoErr(t, err)
	got := map[string]resource.SkillInfo{}
	for _, skill := range skills {
		got[skill.Name] = skill
	}
	for name, scope := range map[string]resource.SkillScope{"root-skill": resource.SkillScopeProject, "shared": resource.SkillScopeProject, "user-skill": resource.SkillScopeUser, "agents-skill": resource.SkillScopeUser} {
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

func TestSessionsExpandAndPromptTheirSkills(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := skillWorkspace(t, f)
	session := f.open(t, "s", cwd, f.fauxModel(t, 0, reply("done")))
	defer session.Stop()
	promptAndWait(t, session, "/skill:root-skill check this")
	page, err := session.Messages(t.Context(), "", 10)
	mustNoErr(t, err)
	if len(page.Messages) == 0 || !strings.Contains(textOf(page.Messages[0]), "Use the root-skill procedure.") {
		t.Fatalf("the skill was not expanded: %+v", page.Messages)
	}
}

func textOf(message conversation.Message) string {
	var text strings.Builder
	for _, block := range message.Content {
		text.WriteString(block.Text)
	}
	return text.String()
}
