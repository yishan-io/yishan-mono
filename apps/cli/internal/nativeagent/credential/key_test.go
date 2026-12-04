package credential

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

type fakeKeyring struct {
	secrets map[string]string
	getErr  error
	setErr  error
}

func newFakeKeyring() *fakeKeyring { return &fakeKeyring{secrets: map[string]string{}} }

func (k *fakeKeyring) Get(service, account string) (string, error) {
	if k.getErr != nil {
		return "", k.getErr
	}
	secret, ok := k.secrets[service+"/"+account]
	if !ok {
		return "", ErrKeyNotFound
	}
	return secret, nil
}

func (k *fakeKeyring) Set(service, account, secret string) error {
	if k.setErr != nil {
		return k.setErr
	}
	k.secrets[service+"/"+account] = secret
	return nil
}

func keyOptions(t *testing.T, keyring Keyring) KeyOptions {
	return KeyOptions{
		Keyring:  keyring,
		Service:  "Yishan Agent",
		Account:  "/profile",
		FilePath: filepath.Join(t.TempDir(), "agent-credentials.key"),
	}
}

func TestLoadKeyCreatesAKeyInTheKeyringAndReusesIt(t *testing.T) {
	ring := newFakeKeyring()
	opts := keyOptions(t, ring)
	first, source, err := LoadKey(opts)
	if err != nil || source != KeySourceKeyring || len(first) != KeySize {
		t.Fatalf("first = %d bytes, %s, %v", len(first), source, err)
	}
	if _, err := os.Stat(opts.FilePath); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("a key file was written beside the keyring: %v", err)
	}
	second, _, err := LoadKey(opts)
	if err != nil || !bytes.Equal(first, second) {
		t.Fatalf("second load differs: %v", err)
	}
}

func TestLoadKeyFallsBackToAnOwnerOnlyFile(t *testing.T) {
	ring := newFakeKeyring()
	ring.getErr = errors.New("no secret service")
	opts := keyOptions(t, ring)
	first, source, err := LoadKey(opts)
	if err != nil || source != KeySourceFile {
		t.Fatalf("source = %s, %v", source, err)
	}
	info, err := os.Stat(opts.FilePath)
	if err != nil || (runtime.GOOS != "windows" && info.Mode().Perm() != 0o600) {
		t.Fatalf("key file: %v %v", info, err)
	}
	// The file keeps serving the key, even once the keyring works again.
	ring.getErr = nil
	second, source, err := LoadKey(opts)
	if err != nil || source != KeySourceFile || !bytes.Equal(first, second) {
		t.Fatalf("second = %s, %v", source, err)
	}
}

func TestLoadKeyNeverReplacesAKeyThatEncryptedCredentials(t *testing.T) {
	ring := newFakeKeyring()
	ring.getErr = errors.New("keychain is locked")
	opts := keyOptions(t, ring)
	opts.HasSealed = true
	if _, _, err := LoadKey(opts); !errors.Is(err, ErrKeyMissing) {
		t.Fatalf("a new key was made while encrypted credentials exist: %v", err)
	}
	if _, err := os.Stat(opts.FilePath); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("a key file was written: %v", err)
	}
}

func TestLoadKeyUsesTheFileWhenTheKeyringCannotStore(t *testing.T) {
	ring := newFakeKeyring()
	ring.setErr = errors.New("read-only keyring")
	_, source, err := LoadKey(keyOptions(t, ring))
	if err != nil || source != KeySourceFile {
		t.Fatalf("source = %s, %v", source, err)
	}
	_, source, err = LoadKey(keyOptions(t, nil))
	if err != nil || source != KeySourceFile {
		t.Fatalf("without a keyring: %s, %v", source, err)
	}
}

func TestLoadKeyWithoutAKeyringReplacesALostKeyFile(t *testing.T) {
	opts := keyOptions(t, nil)
	opts.HasSealed = true
	key, source, err := LoadKey(opts)
	if err != nil || source != KeySourceFile || len(key) != KeySize {
		t.Fatalf("key = %d bytes, %s, %v", len(key), source, err)
	}
}
