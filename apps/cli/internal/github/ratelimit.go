package github

import (
	"net/http"
	"net/textproto"
	"strconv"
	"time"
)

// secondaryRateLimitWait is how long to wait after a secondary rate limit
// that sends no Retry-After; GitHub asks for at least one minute.
const secondaryRateLimitWait = time.Minute

// RateLimit is the primary rate limit GitHub reported on the last response.
type RateLimit struct {
	IsKnown   bool
	Remaining int
	ResetAt   time.Time
}

func parseRateLimit(header textproto.MIMEHeader) RateLimit {
	remaining, err := strconv.Atoi(header.Get("X-Ratelimit-Remaining"))
	if err != nil {
		return RateLimit{}
	}
	limit := RateLimit{IsKnown: true, Remaining: remaining}
	if reset, err := strconv.ParseInt(header.Get("X-Ratelimit-Reset"), 10, 64); err == nil {
		limit.ResetAt = time.Unix(reset, 0)
	}
	return limit
}

// isRateLimitedResponse reports whether a 403/429 is GitHub's primary or
// secondary rate limit rather than a missing permission.
func isRateLimitedResponse(response ghResponse, limit RateLimit) bool {
	if response.Status == http.StatusTooManyRequests {
		return true
	}
	if response.Status != http.StatusForbidden {
		return false
	}
	return response.Header.Get("Retry-After") != "" || (limit.IsKnown && limit.Remaining == 0)
}

// rateLimitRetryAt follows GitHub's guidance: Retry-After first, then the
// primary limit's reset time, else one minute.
func rateLimitRetryAt(now time.Time, header textproto.MIMEHeader, limit RateLimit) time.Time {
	if seconds, err := strconv.Atoi(header.Get("Retry-After")); err == nil && seconds >= 0 {
		return now.Add(time.Duration(seconds) * time.Second)
	}
	if limit.IsKnown && limit.Remaining == 0 && limit.ResetAt.After(now) {
		return limit.ResetAt
	}
	return now.Add(secondaryRateLimitWait)
}
