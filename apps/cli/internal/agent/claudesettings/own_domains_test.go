package claudesettings

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestOwnDomains_AddTheUsersGateways(t *testing.T) {
	configDir := t.TempDir()
	settings := `{"env":{"ANTHROPIC_BASE_URL":"http://10.0.0.2:4000/v1","OTHER":1}}`
	if err := os.WriteFile(filepath.Join(configDir, "settings.json"), []byte(settings), 0o600); err != nil {
		t.Fatal(err)
	}
	got := OwnDomains(configDir, []string{"ANTHROPIC_BASE_URL=https://gateway.example.com/anthropic"})
	for _, want := range []string{"*.anthropic.com", "gateway.example.com", "10.0.0.2"} {
		if !slices.Contains(got, want) {
			t.Errorf("got %v, want %s in it", got, want)
		}
	}
	if got := OwnDomains(t.TempDir(), nil); !slices.Equal(got, ownDomains) {
		t.Errorf("without a gateway: got %v", got)
	}
}
