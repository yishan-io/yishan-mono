package github

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// probeETagLimit bounds the ETag cache. Past it the cache starts over: each
// probe then pays for one full response again, which is harmless.
const probeETagLimit = 1024

// probeState is the Client's conditional-request state: the ETag of the last
// full response per root and path (paths may hold gh's {owner}/{repo}
// placeholders, which resolve per root), the last rate limit seen and the backoff deadline
// every probe waits for after GitHub rate-limited one.
type probeState struct {
	mu           sync.Mutex
	etags        map[string]string
	rateLimit    RateLimit
	backoffUntil time.Time
}

// ProbeResult is the outcome of a conditional request.
type ProbeResult struct {
	// IsChanged is false when GitHub answered 304: nothing changed since the
	// last full response, and the request cost no rate limit.
	IsChanged bool
	// Body is the response body when IsChanged is true.
	Body      []byte
	RateLimit RateLimit
}

// Probe asks GitHub for a REST path (such as repos/<owner>/<name>/pulls/1)
// through `gh api -i`, sending the ETag of the last full response for that
// path, so an unchanged resource answers 304 and costs no rate limit. root is
// the directory gh runs in, which selects the GitHub host. Failures are
// *Failure; after a rate limit every probe fails fast until the backoff ends.
func (c *Client) Probe(ctx context.Context, root string, path string) (ProbeResult, error) {
	if failure := c.probeBackoff(); failure != nil {
		return ProbeResult{}, failure
	}
	args := []string{"api", "-i", path}
	key := probeKey(root, path)
	if etag := c.probeETag(key); etag != "" {
		args = append(args, "-H", "If-None-Match: "+etag)
	}
	stdout, stderr, runErr := c.ghRun(ctx, root, args...)
	response, isResponse := parseGHResponse(stdout)
	if !isResponse {
		return ProbeResult{}, probeRunFailure(runErr, stderr)
	}
	return c.probeResult(key, path, response)
}

// probeResult turns an HTTP response into a result or a Failure, keeping the
// ETag of a full response and starting a backoff on a rate limit.
func (c *Client) probeResult(key string, path string, response ghResponse) (ProbeResult, error) {
	limit := parseRateLimit(response.Header)
	c.recordProbeRateLimit(limit)
	switch {
	case response.Status == http.StatusNotModified:
		return ProbeResult{IsChanged: false, RateLimit: limit}, nil
	case response.Status >= 200 && response.Status < 300:
		c.storeProbeETag(key, response.Header.Get("Etag"))
		return ProbeResult{IsChanged: true, Body: response.Body, RateLimit: limit}, nil
	case response.Status == http.StatusUnauthorized:
		return ProbeResult{}, &Failure{Kind: FailureNotLoggedIn, Message: "GitHub rejected the gh credentials"}
	case isRateLimitedResponse(response, limit):
		retryAt := rateLimitRetryAt(c.now(), response.Header, limit)
		c.startProbeBackoff(retryAt)
		return ProbeResult{}, &Failure{Kind: FailureRateLimited, Message: "GitHub rate limit reached", RetryAt: retryAt}
	case response.Status == http.StatusNotFound:
		return ProbeResult{}, &Failure{Kind: FailureNotFound, Message: "GitHub resource not found: " + path}
	default:
		message := fmt.Sprintf("GitHub answered HTTP %d for %s", response.Status, path)
		return ProbeResult{}, &Failure{Kind: FailureOther, Message: message}
	}
}

// probeRunFailure classifies a gh run that printed no HTTP response.
func probeRunFailure(runErr error, stderr []byte) *Failure {
	if runErr == nil {
		return &Failure{Kind: FailureOther, Message: "gh api printed no HTTP response"}
	}
	if len(stderr) == 0 {
		return ClassifyFailure(runErr)
	}
	return classifyOutput(string(stderr))
}

func probeKey(root string, path string) string {
	return root + "\n" + path
}

func (c *Client) probeETag(key string) string {
	c.probes.mu.Lock()
	defer c.probes.mu.Unlock()
	return c.probes.etags[key]
}

func (c *Client) storeProbeETag(key string, etag string) {
	c.probes.mu.Lock()
	defer c.probes.mu.Unlock()
	if etag == "" {
		delete(c.probes.etags, key)
		return
	}
	if len(c.probes.etags) >= probeETagLimit {
		c.probes.etags = make(map[string]string)
	}
	c.probes.etags[key] = etag
}

// ForgetProbe drops the ETag of path probed from root, for a resource no
// longer probed.
func (c *Client) ForgetProbe(root string, path string) {
	c.probes.mu.Lock()
	defer c.probes.mu.Unlock()
	delete(c.probes.etags, probeKey(root, path))
}

// ProbeRateLimit returns the primary rate limit seen on the last probe.
func (c *Client) ProbeRateLimit() RateLimit {
	c.probes.mu.Lock()
	defer c.probes.mu.Unlock()
	return c.probes.rateLimit
}

func (c *Client) recordProbeRateLimit(limit RateLimit) {
	if !limit.IsKnown {
		return
	}
	c.probes.mu.Lock()
	defer c.probes.mu.Unlock()
	c.probes.rateLimit = limit
}

func (c *Client) startProbeBackoff(until time.Time) {
	c.probes.mu.Lock()
	defer c.probes.mu.Unlock()
	if until.After(c.probes.backoffUntil) {
		c.probes.backoffUntil = until
	}
}

// probeBackoff returns a rate-limit Failure while a backoff is running.
func (c *Client) probeBackoff() *Failure {
	c.probes.mu.Lock()
	defer c.probes.mu.Unlock()
	if !c.now().Before(c.probes.backoffUntil) {
		return nil
	}
	return &Failure{
		Kind:    FailureRateLimited,
		Message: "waiting for the GitHub rate limit to reset",
		RetryAt: c.probes.backoffUntil,
	}
}
