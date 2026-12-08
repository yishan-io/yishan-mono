package provider

import (
	"errors"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
)

func TestDeepSeekKey(t *testing.T) {
	t.Setenv("DEEPSEEK_API_KEY", "sk-env")
	// The daemon's store resolves references such as $DEEPSEEK_API_KEY on Read.
	credentials := ai.NewInMemoryAuthStorage(nil)
	service, err := New(t.Context(), Options{AgentDir: t.TempDir(), Credentials: credentials})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(service.Close)

	// A key only in the environment was never configured in Yishan.
	if _, err := service.DeepSeekKey(t.Context()); !errors.Is(err, ErrNoAPIKey) {
		t.Fatalf("DeepSeekKey() without a saved key: err = %v, want ErrNoAPIKey", err)
	}
	if err := service.SaveAPIKey(t.Context(), DeepSeekProviderID, "$DEEPSEEK_API_KEY", nil); err != nil {
		t.Fatal(err)
	}
	key, err := service.DeepSeekKey(t.Context())
	if err != nil || key != "sk-env" {
		t.Errorf("DeepSeekKey() = %q, %v; want the resolved reference", key, err)
	}
}
