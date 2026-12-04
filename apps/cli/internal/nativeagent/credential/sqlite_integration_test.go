package credential

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/MichaelKinsy/PiG/coding"

	credentialstore "yishan/apps/cli/internal/nativeagent/store"
	"yishan/apps/cli/internal/platform/sqlite"
)

func openSQLiteBackend(t *testing.T) *credentialstore.Credentials {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	return credentialstore.NewCredentials(database)
}

// The SDK's model runtime authenticates a real provider from the store, and
// its logout deletes the row.
func TestStoreBacksTheModelRuntimeOverSQLite(t *testing.T) {
	t.Setenv("PIG_HOME", t.TempDir())
	backend := openSQLiteBackend(t)
	store, err := Open(t.Context(), backend)
	if err != nil {
		t.Fatal(err)
	}
	refresh := false
	noModelsFile := new(*string) // a pointer to nil disables models.json
	runtime, err := coding.CreateModelRuntime(
		t.Context(),
		coding.CreateModelRuntimeOptions{Credentials: store, ModelsPath: noModelsFile, RefreshOnCreate: &refresh},
	)
	if err != nil {
		t.Fatal(err)
	}
	defer runtime.Close()

	if err := store.SaveAPIKey(t.Context(), "deepseek", "sk-test", nil); err != nil {
		t.Fatal(err)
	}
	check, err := runtime.CheckAuth(t.Context(), "deepseek")
	if err != nil || check == nil {
		t.Fatalf("CheckAuth(deepseek) = %+v, %v; want configured", check, err)
	}
	if err := runtime.Logout(t.Context(), "deepseek"); err != nil {
		t.Fatal(err)
	}
	if rows, _ := backend.LoadAll(t.Context()); rows["deepseek"] != nil {
		t.Fatal("logout left the credential in the database")
	}
}

func TestImportedCredentialsLoadIntoTheStoreOnce(t *testing.T) {
	backend := openSQLiteBackend(t)
	path := filepath.Join(t.TempDir(), "auth.json")
	if err := os.WriteFile(path, []byte(piAuthJSON), 0o600); err != nil {
		t.Fatal(err)
	}
	imported, err := ImportAuthFile(t.Context(), backend, path)
	if err != nil || !slices.Contains(imported, "deepseek") {
		t.Fatalf("import = %v, %v", imported, err)
	}
	store, err := Open(t.Context(), backend)
	if err != nil {
		t.Fatal(err)
	}
	if got := readKey(t, store, "deepseek"); got != "sk-d" {
		t.Fatalf("imported key = %q", got)
	}
	if err := store.Delete(t.Context(), "deepseek"); err != nil {
		t.Fatal(err)
	}
	if again, err := ImportAuthFile(t.Context(), backend, path); err != nil || again != nil {
		t.Fatalf("second import = %v, %v; want nothing", again, err)
	}
	reopened, err := Open(t.Context(), backend)
	if err != nil {
		t.Fatal(err)
	}
	if got := readKey(t, reopened, "deepseek"); got != "" {
		t.Fatal("a deleted credential came back")
	}
}
