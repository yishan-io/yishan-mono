package github

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

// restHost is the host of the REST calls that name their repository; they run
// outside a checkout, so gh cannot read the host from a remote.
const restHost = "github.com"

// rest sends one REST request through `gh api` and returns the response of a
// 2xx. body is sent as JSON on gh's stdin; nil sends none. Failures are
// *Failure and never name the body, which may hold a secret.
func (c *Client) rest(ctx context.Context, method, path string, body any) (ghResponse, error) {
	args := []string{"api", "--hostname", restHost, "-i", "-X", method, path}
	var input []byte
	if body != nil {
		var err error
		if input, err = json.Marshal(body); err != nil {
			return ghResponse{}, fmt.Errorf("encode the request for %s: %w", path, err)
		}
		args = append(args, "--input", "-")
	}
	stdout, stderr, runErr := c.ghRunWithInput(ctx, "", input, args...)
	response, isResponse := parseGHResponse(stdout)
	if !isResponse {
		return ghResponse{}, probeRunFailure(runErr, stderr)
	}
	if response.Status >= 200 && response.Status < 300 {
		return response, nil
	}
	return ghResponse{}, c.restFailure(path, response)
}

// restJSON is rest with the response body decoded into target.
func (c *Client) restJSON(ctx context.Context, method, path string, body, target any) (ghResponse, error) {
	response, err := c.rest(ctx, method, path, body)
	if err != nil {
		return ghResponse{}, err
	}
	if err := json.Unmarshal(response.Body, target); err != nil {
		return ghResponse{}, &Failure{Kind: FailureOther, Message: "GitHub's answer for " + path + " cannot be read"}
	}
	return response, nil
}

func (c *Client) restFailure(path string, response ghResponse) *Failure {
	limit := parseRateLimit(response.Header)
	if isRateLimitedResponse(response, limit) {
		return &Failure{
			Kind: FailureRateLimited, Message: "GitHub rate limit reached",
			RetryAt: rateLimitRetryAt(c.now(), response.Header, limit),
		}
	}
	failure := &Failure{
		Kind:    FailureOther,
		Message: fmt.Sprintf("GitHub answered HTTP %d for %s%s", response.Status, path, restMessage(response.Body)),
	}
	switch response.Status {
	case http.StatusUnauthorized:
		failure.Kind = FailureNotLoggedIn
	case http.StatusForbidden:
		failure.Kind = FailureForbidden
	case http.StatusNotFound:
		failure.Kind = FailureNotFound
	}
	return failure
}

// restMessage is ": " and what GitHub says in an error body, or "".
func restMessage(body []byte) string {
	var answer struct {
		Message string `json:"message"`
		Errors  []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if json.Unmarshal(body, &answer) != nil || answer.Message == "" {
		return ""
	}
	messages := []string{answer.Message}
	for _, detail := range answer.Errors {
		if detail.Message != "" {
			messages = append(messages, detail.Message)
		}
	}
	return ": " + strings.Join(messages, "; ")
}

// repoPath is the REST path of a repository ("owner/name").
func repoPath(nameWithOwner string) string {
	owner, name, _ := strings.Cut(nameWithOwner, "/")
	return "repos/" + url.PathEscape(owner) + "/" + url.PathEscape(name)
}

// Login returns the login of the user gh is signed in as.
func (c *Client) Login(ctx context.Context) (string, error) {
	var user struct {
		Login string `json:"login"`
	}
	if _, err := c.restJSON(ctx, http.MethodGet, "user", nil, &user); err != nil {
		return "", err
	}
	if user.Login == "" {
		return "", &Failure{Kind: FailureOther, Message: "GitHub did not say who gh is signed in as"}
	}
	return user.Login, nil
}
