package mcpservers

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"

	"github.com/MichaelKinsy/PiG/coding/mcpext"
	"github.com/rs/zerolog/log"
)

// sealedFile holds the encrypted MCP sign-ins in the agent home.
const sealedFile = "mcp-auth.sealed"

// sealLabel binds the sealed document to its use, so another sealed value
// moved into the file does not open.
const sealLabel = "mcp-auth"

// Sealer encrypts secrets at rest; the agent's credential cipher is one.
type Sealer interface {
	Seal(label string, plaintext []byte) ([]byte, error)
	Open(label string, stored []byte) ([]byte, error)
}

// sealedStorage keeps the extension's OAuth document encrypted in a file,
// under the file backend's lock.
type sealedStorage struct {
	file   *mcpext.FileAuthStorageBackend
	sealer Sealer
}

var _ mcpext.AuthStorageBackend = sealedStorage{}

func newSealedStorage(agentDir string, sealer Sealer) sealedStorage {
	return sealedStorage{file: mcpext.NewFileAuthStorageBackend(filepath.Join(agentDir, sealedFile)), sealer: sealer}
}

// WithLock calls fn with the decrypted document and encrypts what it writes.
func (s sealedStorage) WithLock(fn func(current string, exists bool) (*string, error)) error {
	err := s.file.WithLock(func(stored string, exists bool) (*string, error) {
		current, exists := s.open(stored, exists)
		next, err := fn(current, exists)
		if err != nil || next == nil {
			return nil, err
		}
		sealed, err := s.sealer.Seal(sealLabel, []byte(*next))
		if err != nil {
			return nil, fmt.Errorf("encrypt MCP sign-ins: %w", err)
		}
		out := string(sealed)
		return &out, nil
	})
	if err != nil {
		return fmt.Errorf("MCP sign-ins: %w", err)
	}
	return nil
}

// open decrypts the stored document. Plain JSON (the "{}" the file backend
// creates the file with, or sign-ins stored before encryption) reads as is
// and is encrypted at the next write. Anything else (a lost key) reads as no
// document, so the user signs in again and the next write replaces it.
func (s sealedStorage) open(stored string, exists bool) (string, bool) {
	if !exists || strings.TrimSpace(stored) == "" {
		return "", false
	}
	plaintext, err := s.sealer.Open(sealLabel, []byte(stored))
	if err == nil {
		return string(plaintext), true
	}
	if json.Valid([]byte(stored)) {
		return stored, true
	}
	log.Warn().Err(err).Msg("Yishan agent: MCP sign-ins do not decrypt; they need signing in again")
	return "", false
}
