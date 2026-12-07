package github

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"strings"
)

// graphQLNotFound is the error type GitHub gives a selection that resolves to
// nothing, such as a pull request number that does not exist.
const graphQLNotFound = "NOT_FOUND"

type graphQLError struct {
	Type    string `json:"type"`
	Path    []any  `json:"path"`
	Message string `json:"message"`
}

type graphQLResponse struct {
	Data   json.RawMessage `json:"data"`
	Errors []graphQLError  `json:"errors"`
}

// graphQLVariable is one query variable. A placeholder variable goes through
// `-F`, where gh replaces "{owner}" and "{repo}" with the repository of the
// directory it runs in and reads numbers as numbers; any other value goes
// through `-f` and stays a string.
type graphQLVariable struct {
	Name          string
	Value         string
	IsPlaceholder bool
	IsNumber      bool
}

// runGraphQL runs `gh api graphql` in root. gh exits non-zero when the
// response carries errors but still prints it, so stdout is read first; only
// a run that printed no response is a failure.
func (c *Client) runGraphQL(
	ctx context.Context, root string, query string, variables []graphQLVariable,
) (graphQLResponse, error) {
	args := []string{"api", "graphql", "-f", "query=" + query}
	for _, variable := range variables {
		flag := "-f"
		if variable.IsPlaceholder || variable.IsNumber {
			flag = "-F"
		}
		args = append(args, flag, variable.Name+"="+variable.Value)
	}
	stdout, stderr, runErr := c.ghRun(ctx, root, args...)
	var response graphQLResponse
	if len(bytes.TrimSpace(stdout)) > 0 && json.Unmarshal(stdout, &response) == nil &&
		(len(response.Data) > 0 || len(response.Errors) > 0) {
		return response, nil
	}
	return graphQLResponse{}, graphQLRunFailure(runErr, stderr)
}

// graphQLRunFailure classifies a gh run that printed no GraphQL response.
func graphQLRunFailure(runErr error, stderr []byte) error {
	if runErr == nil {
		return &Failure{Kind: FailureOther, Message: "gh api graphql printed no response"}
	}
	message := strings.TrimSpace(string(stderr))
	if isUnsupportedRepositoryOutput(message) {
		return fmt.Errorf("%w: %s", ErrUnsupportedRepository, message)
	}
	if message == "" {
		return ClassifyFailure(runErr)
	}
	return classifyOutput(message)
}

// graphQLFailure turns response errors into a Failure. A NOT_FOUND below the
// repository only means that selection found nothing and is not a failure.
func graphQLFailure(errors []graphQLError) *Failure {
	for _, graphQLErr := range errors {
		if graphQLErr.Type == graphQLNotFound && len(graphQLErr.Path) > 1 {
			continue
		}
		switch graphQLErr.Type {
		case graphQLNotFound:
			return &Failure{Kind: FailureNotFound, Message: graphQLErr.Message}
		case "RATE_LIMITED":
			return &Failure{Kind: FailureRateLimited, Message: graphQLErr.Message}
		default:
			return classifyOutput(graphQLErr.Message)
		}
	}
	return nil
}
