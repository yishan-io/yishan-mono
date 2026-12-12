package claudesettings

import (
	"os"
	"path/filepath"
	"testing"
)

func TestOwnSandboxEnabled(t *testing.T) {
	const on, off = `{"sandbox":{"enabled":true}}`, `{"sandbox":{"enabled":false}}`
	cases := []struct {
		name                 string
		user, project, local string
		want                 bool
	}{
		{name: "no files"},
		{name: "user", user: on, want: true},
		{name: "other settings only", user: `{"model":"x"}`},
		{name: "project over user", user: off, project: on, want: true},
		{name: "local over project", project: on, local: off},
		{name: "broken file says nothing", user: on, local: `{`, want: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			configDir, root := t.TempDir(), t.TempDir()
			if err := os.Mkdir(filepath.Join(root, ".claude"), 0o755); err != nil {
				t.Fatal(err)
			}
			for path, content := range map[string]string{
				filepath.Join(configDir, "settings.json"):             tc.user,
				filepath.Join(root, ".claude", "settings.json"):       tc.project,
				filepath.Join(root, ".claude", "settings.local.json"): tc.local,
			} {
				if content == "" {
					continue
				}
				if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			if got := OwnSandboxEnabled(configDir, root); got != tc.want {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}
