package credential

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/rs/zerolog/log"
)

// AuthFile is an auth.json whose entries can be taken under its file lock;
// agent/auth.Store implements it for pi's file.
type AuthFile interface {
	TakeEntries(take func(entries map[string]json.RawMessage) ([]string, error)) error
}

// MoveOAuthCredentials moves the OAuth (subscription) credentials of an
// auth.json into importer, once per path: each one the importer stores is
// removed from the file in the same file lock, so pi and the Yishan agent
// never hold the same refresh token (a refresh rotates it and would log the
// other side out). A provider the importer already has stays in the file.
func MoveOAuthCredentials(ctx context.Context, importer Importer, file AuthFile, path string) ([]string, error) {
	var moved []string
	err := file.TakeEntries(func(entries map[string]json.RawMessage) ([]string, error) {
		credentials := map[string][]byte{}
		for providerID, entry := range entries {
			if credential, ok := decodeOAuthCredential(entry); ok {
				credentials[providerID] = credential
			}
		}
		if len(credentials) == 0 {
			return nil, nil
		}
		imported, err := importer.ImportOnce(ctx, "auth-file-oauth:"+path, credentials)
		if err != nil {
			return nil, err
		}
		moved = slices.Sorted(slices.Values(imported))
		return moved, nil
	})
	if err != nil {
		return nil, fmt.Errorf("move OAuth credentials from %s: %w", path, err)
	}
	if len(moved) > 0 {
		log.Info().Strs("providers", moved).Str("path", path).Msg("ys credentials: moved subscription sign-ins from pi")
	}
	return moved, nil
}

// decodeOAuthCredential round-trips an OAuth entry through the SDK's own
// encoding. Other entries return false.
func decodeOAuthCredential(entry json.RawMessage) ([]byte, bool) {
	var credential ai.Credential
	if err := json.Unmarshal(entry, &credential); err != nil || credential.Type != ai.CredentialOAuth {
		return nil, false
	}
	encoded, err := json.Marshal(credential)
	if err != nil {
		return nil, false
	}
	return encoded, true
}
