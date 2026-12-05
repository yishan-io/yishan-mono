package role

import (
	"slices"
	"testing"
)

func TestEffectiveAccess(t *testing.T) {
	cases := map[string]struct {
		role Role
		want Access
	}{
		"inherits the parent's tools": {Role{}, AccessWrite},
		"read-only tools":             {Role{Tools: []string{"read", "grep"}}, AccessRead},
		"no tools":                    {Role{Tools: []string{}}, AccessRead},
		"edits files":                 {Role{Tools: []string{"read", "edit"}}, AccessWrite},
		"runs commands":               {Role{Tools: []string{"bash"}}, AccessWrite},
		"declared read wins":          {Role{Tools: []string{"bash"}, Access: AccessRead}, AccessRead},
		"declared write wins":         {Role{Tools: []string{"read"}, Access: AccessWrite}, AccessWrite},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			if got := tc.role.EffectiveAccess(); got != tc.want {
				t.Fatalf("EffectiveAccess() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestModelRef(t *testing.T) {
	provider, id := Role{Model: "openai/gpt-5/mini"}.ModelRef()
	if provider != "openai" || id != "gpt-5/mini" {
		t.Fatalf("ModelRef() = %q, %q", provider, id)
	}
	if provider, id := (Role{}).ModelRef(); provider != "" || id != "" {
		t.Fatalf("no model: ModelRef() = %q, %q", provider, id)
	}
}

func TestUnknownTools(t *testing.T) {
	role := Role{Tools: []string{"read", "apply_patch", "grep", "glob"}}
	if got := role.UnknownTools([]string{"read", "grep"}); !slices.Equal(got, []string{"apply_patch", "glob"}) {
		t.Fatalf("UnknownTools() = %v", got)
	}
}
