package credential

import (
	"errors"

	"github.com/zalando/go-keyring"
)

// OSKeyring is the operating system's secret store. On macOS it goes through
// /usr/bin/security, so the item trusts that tool rather than the daemon
// binary and a daemon update does not ask the user to allow access again.
type OSKeyring struct{}

var _ Keyring = OSKeyring{}

// Get returns a stored secret, or ErrKeyNotFound.
func (OSKeyring) Get(service, account string) (string, error) {
	secret, err := keyring.Get(service, account)
	if errors.Is(err, keyring.ErrNotFound) {
		return "", ErrKeyNotFound
	}
	return secret, err
}

// Set stores a secret.
func (OSKeyring) Set(service, account, secret string) error {
	return keyring.Set(service, account, secret)
}
