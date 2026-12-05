package nativeagent

import (
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/nativeagent/resource"
)

func TestSessionsLoadTheBuiltinSkillsAfterTheUsersOwn(t *testing.T) {
	f := newFixture(t)
	agentDir := filepath.Join(f.root, "agent")
	mustNoErr(t, InstallBuiltinSkills(agentDir))
	userSkill := filepath.Join(agentDir, "skills", "delegating-task", "SKILL.md")
	mustNoErr(t, os.MkdirAll(filepath.Dir(userSkill), 0o755))
	mustNoErr(t, os.WriteFile(userSkill, []byte("---\nname: delegating-task\ndescription: Mine.\n---\nMine.\n"), 0o644))

	listed, err := f.agent.Skills(t.Context(), f.workspace(t, "w"))
	mustNoErr(t, err)
	scopes := map[string]resource.SkillScope{}
	for _, skill := range listed {
		scopes[skill.Name] = skill.Scope
	}
	if len(scopes) != 3 || scopes["executing-plans"] != resource.SkillScopeBuiltin ||
		scopes["delegating-task"] != resource.SkillScopeUser {
		t.Fatalf("skills = %v", scopes)
	}
}
