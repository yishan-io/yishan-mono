// Package beta holds a fixture type for the generator's name collision test.
package beta

// Result shares its name with alpha.Result.
type Result struct {
	B int `json:"b"`
}
