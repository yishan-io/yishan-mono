package rpc

import "testing"

// TestServerErrorCodesAreUnique guards against two project codes sharing a
// wire value, which makes them indistinguishable to clients.
func TestServerErrorCodesAreUnique(t *testing.T) {
	codes := map[string]int{
		"CodeServerError":     CodeServerError,
		"CodeSessionExists":   CodeSessionExists,
		"CodePathRestricted":  CodePathRestricted,
		"CodeNotFound":        CodeNotFound,
		"CodeSessionInactive": CodeSessionInactive,
		"CodeToolUnavailable": CodeToolUnavailable,
	}
	seen := map[int]string{}
	for name, code := range codes {
		if other, ok := seen[code]; ok {
			t.Fatalf("%s and %s share wire code %d", name, other, code)
		}
		seen[code] = name
	}
}
