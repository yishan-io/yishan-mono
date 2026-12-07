package github

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"yishan/apps/cli/internal/apperror"
)

//go:embed pull_request_fields.graphql
var pullRequestFieldsFragment string

// branchPullRequestCandidates bounds how many pull requests with a branch's
// name are read before filtering by head repository: forks reuse branch names,
// so the newest match is not always the workspace's own pull request.
const branchPullRequestCandidates = 10

// PullRequestTarget names one pull request to read: by Number, or as the
// newest pull request whose head is Branch in HeadRepository ("owner/name";
// empty keeps only pull requests opened from the queried repository itself).
type PullRequestTarget struct {
	Number         int
	Branch         string
	HeadRepository string
}

// PullRequestQuery reads several pull requests of one repository in a single
// GraphQL request. Root is the directory gh runs in, which selects the GitHub
// host; NameWithOwner is the repository, or "" for the one gh resolves for Root.
type PullRequestQuery struct {
	Root          string
	NameWithOwner string
	Targets       []PullRequestTarget
}

// PullRequestDetails holds one result per target, in target order, and what
// the request cost.
type PullRequestDetails struct {
	PullRequests []BranchPullRequestStatus
	// Cost is the GraphQL rate-limit points the request used.
	Cost      int
	RateLimit RateLimit
}

type graphQLPullRequestData struct {
	RateLimit *struct {
		Cost      int       `json:"cost"`
		Remaining int       `json:"remaining"`
		ResetAt   time.Time `json:"resetAt"`
	} `json:"rateLimit"`
	Repository map[string]json.RawMessage `json:"repository"`
}

// PullRequestDetails reads every target of query with one `gh api graphql`
// call. A target that matches no pull request has Found false.
func (c *Client) PullRequestDetails(ctx context.Context, query PullRequestQuery) (PullRequestDetails, error) {
	if len(query.Targets) == 0 {
		return PullRequestDetails{}, nil
	}
	text, variables, err := buildPullRequestQuery(query)
	if err != nil {
		return PullRequestDetails{}, err
	}
	response, err := c.runGraphQL(ctx, query.Root, text, variables)
	if err != nil {
		return PullRequestDetails{}, err
	}
	if failure := graphQLFailure(response.Errors); failure != nil {
		return PullRequestDetails{}, failure
	}
	return decodePullRequestDetails(response.Data, query.Targets)
}

func buildPullRequestQuery(query PullRequestQuery) (string, []graphQLVariable, error) {
	variables, err := repositoryVariables(query.NameWithOwner)
	if err != nil {
		return "", nil, err
	}
	declarations := []string{"$owner: String!", "$name: String!"}
	var selections strings.Builder
	for index, target := range query.Targets {
		alias := targetAlias(index)
		selection, variable, err := targetSelection(alias, target)
		if err != nil {
			return "", nil, err
		}
		declaredType := "String!"
		if variable.IsNumber {
			declaredType = "Int!"
		}
		declarations = append(declarations, "$"+alias+": "+declaredType)
		variables = append(variables, variable)
		selections.WriteString(selection)
	}
	text := "query(" + strings.Join(declarations, ", ") + ") {\n" +
		"  rateLimit { cost remaining resetAt }\n" +
		"  repository(owner: $owner, name: $name) {\n" + selections.String() + "  }\n}\n" +
		pullRequestFieldsFragment
	return text, variables, nil
}

// repositoryVariables names the queried repository, or lets gh fill in the
// repository of the directory it runs in.
func repositoryVariables(nameWithOwner string) ([]graphQLVariable, error) {
	if nameWithOwner == "" {
		return []graphQLVariable{
			{Name: "owner", Value: "{owner}", IsPlaceholder: true},
			{Name: "name", Value: "{repo}", IsPlaceholder: true},
		}, nil
	}
	owner, name, ok := strings.Cut(nameWithOwner, "/")
	if !ok || owner == "" || name == "" || strings.Contains(name, "/") {
		return nil, apperror.New(apperror.InvalidParams, "repository must be owner/name: "+nameWithOwner)
	}
	return []graphQLVariable{{Name: "owner", Value: owner}, {Name: "name", Value: name}}, nil
}

func targetSelection(alias string, target PullRequestTarget) (string, graphQLVariable, error) {
	switch {
	case target.Number > 0:
		variable := graphQLVariable{Name: alias, Value: strconv.Itoa(target.Number), IsNumber: true}
		return fmt.Sprintf("    %s: pullRequest(number: $%s) { ...PullRequestFields }\n", alias, alias), variable, nil
	case target.Branch != "":
		variable := graphQLVariable{Name: alias, Value: target.Branch}
		selection := fmt.Sprintf("    %s: pullRequests(headRefName: $%s, first: %d, states: [OPEN, CLOSED, MERGED], "+
			"orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ...PullRequestFields } }\n",
			alias, alias, branchPullRequestCandidates)
		return selection, variable, nil
	default:
		message := "a pull request target needs a number or a branch"
		return "", graphQLVariable{}, apperror.New(apperror.InvalidParams, message)
	}
}

func targetAlias(index int) string {
	return "t" + strconv.Itoa(index)
}

func decodePullRequestDetails(data json.RawMessage, targets []PullRequestTarget) (PullRequestDetails, error) {
	var decoded graphQLPullRequestData
	if err := json.Unmarshal(data, &decoded); err != nil {
		return PullRequestDetails{}, &Failure{
			Kind:    FailureOther,
			Message: "failed to parse the GitHub GraphQL response",
		}
	}
	if decoded.Repository == nil {
		return PullRequestDetails{}, &Failure{Kind: FailureNotFound, Message: "GitHub repository not found"}
	}
	details := PullRequestDetails{PullRequests: make([]BranchPullRequestStatus, len(targets))}
	if decoded.RateLimit != nil {
		details.Cost = decoded.RateLimit.Cost
		details.RateLimit = RateLimit{IsKnown: true, Remaining: decoded.RateLimit.Remaining,
			ResetAt: decoded.RateLimit.ResetAt}
	}
	for index, target := range targets {
		node, isFound, err := pickPullRequest(decoded.Repository[targetAlias(index)], target)
		if err != nil {
			return PullRequestDetails{}, err
		}
		details.PullRequests[index] = BranchPullRequestStatus{Found: false, Branch: target.Branch}
		if isFound {
			details.PullRequests[index] = node.toStatus()
		}
	}
	return details, nil
}

// pickPullRequest reads one target's selection: the pull request itself for a
// number, or the newest candidate whose head is in the target's repository.
func pickPullRequest(raw json.RawMessage, target PullRequestTarget) (graphQLPullRequest, bool, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return graphQLPullRequest{}, false, nil
	}
	parseFailure := &Failure{Kind: FailureOther, Message: "failed to parse a GitHub pull request"}
	if target.Number > 0 {
		var node graphQLPullRequest
		if err := json.Unmarshal(raw, &node); err != nil {
			return graphQLPullRequest{}, false, parseFailure
		}
		return node, true, nil
	}
	var candidates graphQLNodes[graphQLPullRequest]
	if err := json.Unmarshal(raw, &candidates); err != nil {
		return graphQLPullRequest{}, false, parseFailure
	}
	for _, candidate := range candidates.Nodes {
		if candidate.headIsIn(target.HeadRepository) {
			return candidate, true, nil
		}
	}
	return graphQLPullRequest{}, false, nil
}
