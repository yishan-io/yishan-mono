package daemon

import (
	"os"
	"testing"
)

// unsetForTest unsets key for one test, restoring it afterwards.
func unsetForTest(t *testing.T, key string) {
	t.Helper()
	t.Setenv(key, "")
	if err := os.Unsetenv(key); err != nil {
		t.Fatal(err)
	}
}

func TestUseUserProxyTakesTheSettingsTheDaemonHasNot(t *testing.T) {
	unset := []string{"HTTP_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy", "NO_PROXY", "no_proxy"}
	for _, key := range unset {
		unsetForTest(t, key)
	}
	t.Setenv("HTTPS_PROXY", "http://started-with:1")

	useUserProxy([]string{
		"HTTPS_PROXY=http://login:8080", "HTTP_PROXY=http://login:8080", "NO_PROXY=localhost", "PATH=/login/bin",
	})

	for key, want := range map[string]string{
		"HTTPS_PROXY": "http://started-with:1", "HTTP_PROXY": "http://login:8080", "NO_PROXY": "localhost",
	} {
		if got := os.Getenv(key); got != want {
			t.Errorf("%s = %q, want %q", key, got, want)
		}
	}
	if _, set := os.LookupEnv("http_proxy"); set {
		t.Error("http_proxy is set though the login shell has none")
	}
}
