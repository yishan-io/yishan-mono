// Package forwarded holds what the sources share that take the requests the
// relay forwards: the request, the check of its signature, and what became of
// it.
package forwarded

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"unicode/utf8"
)

const signaturePrefix = "sha256="

// maxTextBytes is how much of a long text an event keeps. The text goes into
// prompts and the run history, where the relay's 1 MiB is too much.
const maxTextBytes = 32 << 10

// Status is what became of a request.
type Status string

// Request statuses.
const (
	// Accepted: the event was stored, or the source has no use for it and the
	// sender must not try again.
	Accepted  Status = "accepted"
	Duplicate Status = "duplicate"
	// Rejected: the hook is unknown or removed, or the request is not
	// genuine.
	Rejected Status = "rejected"
)

// Request is one signed request to the URL of a hook.
type Request struct {
	// ID is the relay's id of this attempt.
	ID         string
	HookID     string
	ReceivedAt string
	// Headers are the request headers, with lower-case names.
	Headers map[string]string
	// Body is the raw body, as signed.
	Body []byte
}

// ValidSignature checks "sha256=<hex HMAC-SHA256 of body>" in constant time.
func ValidSignature(secret string, body []byte, signature string) bool {
	digest, found := strings.CutPrefix(strings.ToLower(strings.TrimSpace(signature)), signaturePrefix)
	if !found {
		return false
	}
	given, err := hex.DecodeString(digest)
	if err != nil {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	return hmac.Equal(given, mac.Sum(nil))
}

// Text is raw as text, cut between characters when it is too long for an
// event.
func Text(raw []byte) string {
	if len(raw) <= maxTextBytes {
		return strings.ToValidUTF8(string(raw), "�")
	}
	end := maxTextBytes
	for end > maxTextBytes-utf8.UTFMax && !utf8.RuneStart(raw[end]) {
		end--
	}
	return strings.ToValidUTF8(string(raw[:end]), "�") +
		fmt.Sprintf("\n[cut: the first %d of %d bytes]", end, len(raw))
}
