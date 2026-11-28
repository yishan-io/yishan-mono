package credential

import (
	"context"
	"errors"
	"fmt"

	"github.com/rs/zerolog/log"
)

// RawBackend is the persistent store under SealedBackend: it keeps credentials
// as opaque bytes and records one-time imports. adapter/sqlite implements it.
type RawBackend interface {
	Backend
	Importer
}

// SealedBackend encrypts credentials on their way into a RawBackend and
// decrypts them on the way out. It is both the Store's Backend and the
// import's Importer, so no credential reaches storage unencrypted.
type SealedBackend struct {
	inner  RawBackend
	cipher *Cipher
}

var (
	_ Backend  = (*SealedBackend)(nil)
	_ Importer = (*SealedBackend)(nil)
)

// NewSealedBackend wraps inner with cipher.
func NewSealedBackend(inner RawBackend, cipher *Cipher) *SealedBackend {
	return &SealedBackend{inner: inner, cipher: cipher}
}

// LoadAll decrypts every stored credential. A credential written before
// encryption is encrypted in place; one that does not decrypt (a lost key)
// is skipped with a warning and left untouched, so the user can add it again.
func (b *SealedBackend) LoadAll(ctx context.Context) (map[string][]byte, error) {
	stored, err := b.inner.LoadAll(ctx)
	if err != nil {
		return nil, err
	}
	out := make(map[string][]byte, len(stored))
	for providerID, value := range stored {
		plaintext, err := b.cipher.Open(providerID, value)
		if errors.Is(err, errNotSealed) {
			if err := b.Save(ctx, providerID, value); err != nil {
				return nil, fmt.Errorf("encrypt stored credential %s: %w", providerID, err)
			}
			plaintext, err = value, nil
		}
		if err != nil {
			log.Warn().Err(err).Str("provider", providerID).Msg("ys credentials: skipping a stored credential that does not decrypt")
			continue
		}
		out[providerID] = plaintext
	}
	return out, nil
}

// Save encrypts and stores one provider's credential.
func (b *SealedBackend) Save(ctx context.Context, providerID string, credentialJSON []byte) error {
	sealed, err := b.cipher.Seal(providerID, credentialJSON)
	if err != nil {
		return err
	}
	return b.inner.Save(ctx, providerID, sealed)
}

// Delete removes one provider's credential.
func (b *SealedBackend) Delete(ctx context.Context, providerID string) error {
	return b.inner.Delete(ctx, providerID)
}

// ImportOnce encrypts imported credentials before the one-time import stores them.
func (b *SealedBackend) ImportOnce(ctx context.Context, source string, credentials map[string][]byte) ([]string, error) {
	sealed := make(map[string][]byte, len(credentials))
	for providerID, credentialJSON := range credentials {
		value, err := b.cipher.Seal(providerID, credentialJSON)
		if err != nil {
			return nil, err
		}
		sealed[providerID] = value
	}
	return b.inner.ImportOnce(ctx, source, sealed)
}
