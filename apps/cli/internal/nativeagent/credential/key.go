package credential

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// ErrKeyNotFound is what a Keyring returns for a key it does not hold.
var ErrKeyNotFound = errors.New("credential key not found")

// ErrKeyMissing is LoadKey's error when the keyring cannot give the key that
// encrypted the stored credentials.
var ErrKeyMissing = errors.New("credential key is missing")

// Keyring is the operating system's secret store (macOS Keychain, Windows
// Credential Manager, the Secret Service on Linux).
type Keyring interface {
	Get(service, account string) (string, error)
	Set(service, account, secret string) error
}

// KeySource says where the encryption key lives.
type KeySource string

const (
	KeySourceKeyring KeySource = "keyring"
	KeySourceFile    KeySource = "file"
)

// KeyOptions locates the credential encryption key.
type KeyOptions struct {
	// Keyring holds the key when the system has one; nil uses the file only.
	Keyring          Keyring
	Service, Account string
	// FilePath holds the key where the keyring is unavailable.
	FilePath string
	// HasSealed says encrypted credentials already exist. A keyring that fails
	// then stops LoadKey instead of a new key orphaning them. Without a
	// keyring nothing else could hold their key, so a new one is made and they
	// stay unreadable until they are saved again.
	HasSealed bool
}

// LoadKey returns the credential encryption key: the keyring's, else the key
// file's, else a new key saved to the keyring, or to the file (0600) when the
// keyring cannot store it.
func LoadKey(opts KeyOptions) ([]byte, KeySource, error) {
	keyringErr := ErrKeyNotFound
	if opts.Keyring != nil {
		secret, err := opts.Keyring.Get(opts.Service, opts.Account)
		if err == nil {
			key, err := decodeKey(secret)
			return key, KeySourceKeyring, err
		}
		keyringErr = err
	}
	if key, err := readKeyFile(opts.FilePath); err == nil || !errors.Is(err, os.ErrNotExist) {
		return key, KeySourceFile, err
	}
	if opts.HasSealed && opts.Keyring != nil {
		return nil, "", fmt.Errorf(
			"%w (keyring: %w); encrypted credentials cannot be read", ErrKeyMissing, keyringErr,
		)
	}
	return createKey(opts, errors.Is(keyringErr, ErrKeyNotFound))
}

// createKey makes a new key, kept in the keyring when it is usable.
func createKey(opts KeyOptions, keyringUsable bool) ([]byte, KeySource, error) {
	key := make([]byte, KeySize)
	if _, err := rand.Read(key); err != nil {
		return nil, "", fmt.Errorf("generate credential key: %w", err)
	}
	secret := base64.StdEncoding.EncodeToString(key)
	if opts.Keyring != nil && keyringUsable {
		if err := opts.Keyring.Set(opts.Service, opts.Account, secret); err == nil {
			return key, KeySourceKeyring, nil
		}
	}
	if err := writeKeyFile(opts.FilePath, secret); err != nil {
		return nil, "", err
	}
	return key, KeySourceFile, nil
}

func readKeyFile(path string) ([]byte, error) {
	if path == "" {
		return nil, os.ErrNotExist
	}
	secret, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	return decodeKey(string(secret))
}

func writeKeyFile(path, secret string) error {
	if path == "" {
		return errors.New("no keyring and no key file for agent credentials")
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return fmt.Errorf("create credential key directory: %w", err)
	}
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return fmt.Errorf("create credential key file: %w", err)
	}
	if _, err := file.WriteString(secret); err != nil {
		_ = file.Close() // the write error is the one to report
		return fmt.Errorf("write credential key file: %w", err)
	}
	return file.Close()
}

func decodeKey(secret string) ([]byte, error) {
	key, err := base64.StdEncoding.DecodeString(strings.TrimSpace(secret))
	if err != nil || len(key) != KeySize {
		return nil, errors.New("stored credential key is malformed")
	}
	return key, nil
}
