package preferences

import "encoding/json"

const (
	MethodPreferencesGet = "preferences.get"
	MethodPreferencesSet = "preferences.set"
)

// GetParams addresses one exact opaque scope/key pair.
// Scope is 1..1024 bytes; key is 1..256 bytes; neither is normalized.
// Both methods return {found:false} without value for absence, or
// {found:true,value:JSON} for a stored entry (including explicit null).
// Payload schemas, versions, defaults, and legacy workspace-order migration
// belong exclusively to the caller. The service gives no key special
// runtime behavior; the daemon may follow a stored value through Deps.OnSet.
type GetParams struct {
	Scope string `json:"scope"`
	Key   string `json:"key"`
}

// SetParams requires Value; JSON null is distinct from omission.
// InitializeOnly atomically preserves an existing value and returns it.
// Value must be valid JSON of at most 1 MiB. Omission is invalid, not null.
// Writes replace the whole value; initializeOnly defaults to false.
type SetParams struct {
	Scope          string          `json:"scope"`
	Key            string          `json:"key"`
	Value          json.RawMessage `json:"value"`
	InitializeOnly bool            `json:"initializeOnly,omitempty"`
}

// Preference distinguishes an absent entry from a stored JSON null.
// Value is opaque: reads validate JSON syntax but never interpret or repair payloads.
type Preference struct {
	Found bool            `json:"found"`
	Value json.RawMessage `json:"value,omitempty"`
}
