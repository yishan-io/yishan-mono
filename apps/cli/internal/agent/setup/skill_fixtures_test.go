package setup

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// withPiHome lays out a temp HOME with the pi agent dir structure and points
// the default resolvers at it via $HOME.
func withPiHome(t *testing.T) string {
	t.Helper()
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	agentDir := filepath.Join(homeDir, ".yishan", "pi", "agent")
	if err := os.MkdirAll(filepath.Join(agentDir, "npm", "node_modules"), 0o755); err != nil {
		t.Fatalf("create agent dirs: %v", err)
	}
	return homeDir
}

func writeAgentSettings(t *testing.T, packages []string, skills []string) {
	t.Helper()
	homeDir, _ := os.UserHomeDir()
	path := filepath.Join(homeDir, ".yishan", "pi", "agent", "settings.json")
	quoted := func(entries []string) string {
		quotedEntries := make([]string, len(entries))
		for idx, entry := range entries {
			quotedEntries[idx] = `"` + entry + `"`
		}
		return strings.Join(quotedEntries, ", ")
	}
	content := "{"
	if len(packages) > 0 {
		content += `"packages": [` + quoted(packages) + `]`
	}
	if len(skills) > 0 {
		if len(packages) > 0 {
			content += ", "
		}
		content += `"skills": [` + quoted(skills) + `]`
	}
	content += "}"
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatalf("write settings.json: %v", err)
	}
}

func writeNPMPackage(t *testing.T, pkgName string, skills map[string]string, piManifest []string) {
	t.Helper()
	homeDir, _ := os.UserHomeDir()
	pkgDir := filepath.Join(homeDir, ".yishan", "pi", "agent", "npm", "node_modules", filepath.FromSlash(pkgName))
	if err := os.MkdirAll(pkgDir, 0o755); err != nil {
		t.Fatalf("mkdir package %s: %v", pkgName, err)
	}
	if err := os.WriteFile(
		filepath.Join(pkgDir, "package.json"),
		[]byte(`{"name":"`+pkgName+`","version":"1.2.3"}`),
		0o644,
	); err != nil {
		t.Fatalf("write package.json for %s: %v", pkgName, err)
	}
	if piManifest != nil {
		manifest := `{"pi":{"skills":["` + strings.Join(piManifest, `","`) + `"]}}`
		if err := os.WriteFile(
			filepath.Join(pkgDir, "package.json"),
			[]byte(`{"name":"`+pkgName+`","version":"1.2.3",`+manifest[1:]),
			0o644,
		); err != nil {
			t.Fatalf("write manifest for %s: %v", pkgName, err)
		}
	}
	skillsDir := filepath.Join(pkgDir, "skills")
	for skillName, description := range skills {
		if err := os.MkdirAll(filepath.Join(skillsDir, skillName), 0o755); err != nil {
			t.Fatalf("mkdir package skill %s: %v", skillName, err)
		}
		content := "---\nname: " + skillName + "\ndescription: " + description + "\n---\n"
		if err := os.WriteFile(filepath.Join(skillsDir, skillName, "SKILL.md"), []byte(content), 0o644); err != nil {
			t.Fatalf("write package skill %s: %v", skillName, err)
		}
	}
}
