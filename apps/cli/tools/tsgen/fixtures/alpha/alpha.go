// Package alpha holds a fixture type for the generator's name collision test.
package alpha

// Result shares its name with beta.Result.
type Result struct {
	A string `json:"a"`
}
