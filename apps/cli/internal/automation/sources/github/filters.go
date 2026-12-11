package github

import (
	"encoding/json"
	"fmt"
	"slices"

	"yishan/apps/cli/internal/eventhub"
)

// Filters narrow the events of a GitHub rule; an empty list does not.
type Filters struct {
	Repos []string `json:"repos,omitempty"`
	// Labels match an event whose pull request or issue has one of them; for
	// TypeIssueLabeled, the label that was added.
	Labels   []string `json:"labels,omitempty"`
	Branches []string `json:"branches,omitempty"`
	// Senders narrow the allowlist and never widen it: events from others do
	// not reach the hub.
	Senders []string `json:"senders,omitempty"`
}

// HasLabels reports whether events of a type can be filtered by label.
func HasLabels(eventType string) bool { return eventType != TypeCIFailed }

// HasBranches reports whether events of a type can be filtered by branch.
func HasBranches(eventType string) bool { return eventType == TypeCIFailed }

// ParseFilters reads a rule's filters.
func ParseFilters(raw json.RawMessage) (Filters, error) {
	var filters Filters
	if err := json.Unmarshal(raw, &filters); err != nil {
		return Filters{}, fmt.Errorf("read GitHub filters: %w", err)
	}
	return filters, nil
}

// filtered are the payload fields filters look at.
type filtered struct {
	Repo   string   `json:"repo"`
	Sender string   `json:"sender"`
	Branch string   `json:"branch"`
	Label  string   `json:"label"`
	Labels []string `json:"labels"`
}

func filteredOf(event eventhub.Event) (filtered, error) {
	var fields filtered
	if err := json.Unmarshal(event.Payload, &fields); err != nil {
		return filtered{}, fmt.Errorf("read GitHub payload: %w", err)
	}
	return fields, nil
}

// RepoOf returns the repository ("owner/name") of an event of this source.
func RepoOf(event eventhub.Event) (string, error) {
	fields, err := filteredOf(event)
	return fields.Repo, err
}

// Matches applies the filters of rule to event. It is the hub's filter of
// Source; the hub checks the project itself.
func Matches(rule eventhub.Rule, event eventhub.Event) (bool, error) {
	filters, err := ParseFilters(rule.Filters)
	if err != nil {
		return false, err
	}
	fields, err := filteredOf(event)
	if err != nil {
		return false, err
	}
	labels := fields.Labels
	if event.Type == TypeIssueLabeled {
		labels = []string{fields.Label}
	}
	hasLabel := slices.ContainsFunc(labels, func(label string) bool { return containsFold(filters.Labels, label) })
	return (len(filters.Repos) == 0 || containsFold(filters.Repos, fields.Repo)) &&
		(len(filters.Senders) == 0 || containsFold(filters.Senders, fields.Sender)) &&
		(len(filters.Branches) == 0 || slices.Contains(filters.Branches, fields.Branch)) &&
		(len(filters.Labels) == 0 || hasLabel), nil
}
