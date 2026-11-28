package credential

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/rs/zerolog/log"
)

// Importer copies credentials from a named source at most once.
// adapter/sqlite.AgentCredentialStore implements it.
type Importer interface {
	ImportOnce(ctx context.Context, source string, credentials map[string][]byte) ([]string, error)
}

// ImportAuthFile copies the API keys and subscription (OAuth) sign-ins of an
// auth.json file (the format pi and PiG write) into importer, once per path.
// It only reads the file. A missing file imports nothing and is not
// recorded, so a later start can still import it. Call it before Open so the
// store loads what it imported. Entries that do not decode as credentials are
// skipped.
//
// A copied sign-in shares its refresh token with the file's owner until one
// side refreshes; the other side then has to sign in again.
func ImportAuthFile(ctx context.Context, importer Importer, path string) ([]string, error) {
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", path, err)
	}
	var entries map[string]json.RawMessage
	if err := json.Unmarshal(raw, &entries); err != nil {
		return nil, fmt.Errorf("decode %s: %w", path, err)
	}
	apiKeys, signIns := splitImportable(entries, path)
	// API keys and sign-ins are recorded apart, so a profile that imported its
	// API keys before sign-ins were imported still gets the sign-ins once.
	var imported []string
	for source, credentials := range map[string]map[string][]byte{"auth-file:" + path: apiKeys, "auth-file-oauth:" + path: signIns} {
		names, err := importer.ImportOnce(ctx, source, credentials)
		if err != nil {
			return nil, fmt.Errorf("import %s: %w", path, err)
		}
		imported = append(imported, names...)
	}
	slices.Sort(imported)
	return imported, nil
}

// splitImportable decodes the entries pi wrote into API keys and OAuth
// sign-ins; anything else is skipped.
func splitImportable(entries map[string]json.RawMessage, path string) (apiKeys, signIns map[string][]byte) {
	apiKeys, signIns = map[string][]byte{}, map[string][]byte{}
	for providerID, entry := range entries {
		credential, kind, ok := decodeImportedCredential(entry)
		switch {
		case !ok:
			log.Info().Str("provider", providerID).Str("path", path).Msg("ys credentials: not importing an auth.json entry that is not a credential")
		case kind == ai.CredentialOAuth:
			signIns[providerID] = credential
		default:
			apiKeys[providerID] = credential
		}
	}
	return apiKeys, signIns
}

// legacyAPIKeyField is the API-key field name older auth.json files used; the
// SDK migrates it only when it loads a file itself.
const legacyAPIKeyField = "apiKey"

// decodeImportedCredential round-trips an API-key or OAuth entry through the
// SDK's own encoding and moves a legacy apiKey field to key. Other entries
// return false.
func decodeImportedCredential(entry json.RawMessage) ([]byte, ai.CredentialType, bool) {
	var credential ai.Credential
	if err := json.Unmarshal(entry, &credential); err != nil || (credential.Type != ai.CredentialAPIKey && credential.Type != ai.CredentialOAuth) {
		return nil, "", false
	}
	if legacy, ok := credential.Extra[legacyAPIKeyField]; ok && credential.Key == "" {
		if err := json.Unmarshal(legacy, &credential.Key); err != nil {
			return nil, "", false
		}
		delete(credential.Extra, legacyAPIKeyField)
	}
	encoded, err := json.Marshal(credential)
	if err != nil {
		return nil, "", false
	}
	return encoded, credential.Type, true
}
