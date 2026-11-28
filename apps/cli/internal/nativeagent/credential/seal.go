package credential

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
)

// KeySize is the length of a credential encryption key (AES-256).
const KeySize = 32

// sealedPrefix marks a stored credential as encrypted, and its format version.
var sealedPrefix = []byte("ys-sealed:v1:")

// errNotSealed reports a stored credential written before encryption.
var errNotSealed = errors.New("credential is not encrypted")

// Cipher encrypts credentials at rest with AES-256-GCM. Each credential is
// bound to its provider id, so a row moved to another provider does not open.
type Cipher struct{ aead cipher.AEAD }

// NewCipher creates a cipher from a KeySize-byte key.
func NewCipher(key []byte) (*Cipher, error) {
	if len(key) != KeySize {
		return nil, fmt.Errorf("credential key is %d bytes, want %d", len(key), KeySize)
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, fmt.Errorf("create credential cipher: %w", err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("create credential cipher: %w", err)
	}
	return &Cipher{aead: aead}, nil
}

// Seal encrypts one provider's credential JSON.
func (c *Cipher) Seal(providerID string, plaintext []byte) ([]byte, error) {
	nonce := make([]byte, c.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, fmt.Errorf("credential nonce: %w", err)
	}
	sealed := c.aead.Seal(nonce, nonce, plaintext, []byte(providerID))
	encoded := base64.StdEncoding.EncodeToString(sealed)
	return append(append([]byte{}, sealedPrefix...), encoded...), nil
}

// Open decrypts one provider's stored credential. A credential written before
// encryption returns errNotSealed.
func (c *Cipher) Open(providerID string, stored []byte) ([]byte, error) {
	if !IsSealed(stored) {
		return nil, errNotSealed
	}
	sealed, err := base64.StdEncoding.DecodeString(string(stored[len(sealedPrefix):]))
	if err != nil {
		return nil, fmt.Errorf("decode sealed credential: %w", err)
	}
	if len(sealed) < c.aead.NonceSize() {
		return nil, errors.New("sealed credential is truncated")
	}
	nonce, ciphertext := sealed[:c.aead.NonceSize()], sealed[c.aead.NonceSize():]
	plaintext, err := c.aead.Open(nil, nonce, ciphertext, []byte(providerID))
	if err != nil {
		return nil, fmt.Errorf("decrypt credential: %w", err)
	}
	return plaintext, nil
}

// IsSealed reports whether a stored credential is encrypted.
func IsSealed(stored []byte) bool { return bytes.HasPrefix(stored, sealedPrefix) }
