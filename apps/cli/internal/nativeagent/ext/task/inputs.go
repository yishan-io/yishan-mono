package task

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/localtask"
)

// statusList is one status or a list of them.
type statusList []string

func (s *statusList) UnmarshalJSON(data []byte) error {
	var one string
	if err := json.Unmarshal(data, &one); err == nil {
		*s = statusList{one}
		return nil
	}
	var many []string
	if err := json.Unmarshal(data, &many); err != nil {
		return fmt.Errorf("status must be a status or a list of them: %w", err)
	}
	*s = many
	return nil
}

type listInput struct {
	Status      statusList `json:"status"`
	Priority    string     `json:"priority"`
	WorkspaceID string     `json:"workspaceId"`
	Tags        []string   `json:"tags"`
}

func (in listInput) statuses() []localtask.Status {
	statuses := make([]localtask.Status, 0, len(in.Status))
	for _, status := range in.Status {
		statuses = append(statuses, localtask.Status(status))
	}
	return statuses
}

type searchInput struct {
	Query string `json:"query"`
	listInput
}

type startInput struct {
	Title              string   `json:"title"`
	Description        *string  `json:"description"`
	Goal               *string  `json:"goal"`
	Context            *string  `json:"context"`
	AcceptanceCriteria []string `json:"acceptanceCriteria"`
	Priority           string   `json:"priority"`
	ExternalURL        string   `json:"externalUrl"`
	Tags               []string `json:"tags"`
	WorkspaceID        string   `json:"workspaceId"`
}

// description is either the given description or one built from the goal,
// context and acceptance criteria, as pi-task builds it.
func (in startInput) description() (string, error) {
	if strings.TrimSpace(in.Title) == "" {
		return "", errors.New("title must not be empty")
	}
	if in.Description != nil {
		if in.Goal != nil || in.Context != nil || in.AcceptanceCriteria != nil {
			return "", errors.New("provide description or goal/context/acceptanceCriteria, not both")
		}
		return strings.TrimSpace(*in.Description), nil
	}
	var sections []string
	if in.Goal != nil {
		sections = append(sections, "## Goal\n\n"+strings.TrimSpace(*in.Goal))
	}
	if in.Context != nil {
		sections = append(sections, "## Context\n\n"+strings.TrimSpace(*in.Context))
	}
	if len(in.AcceptanceCriteria) > 0 {
		criteria := make([]string, 0, len(in.AcceptanceCriteria))
		for _, criterion := range in.AcceptanceCriteria {
			if strings.TrimSpace(criterion) == "" {
				return "", errors.New("acceptance criterion must not be empty")
			}
			criteria = append(criteria, "- "+strings.TrimSpace(criterion))
		}
		sections = append(sections, "## Acceptance Criteria\n\n"+strings.Join(criteria, "\n"))
	}
	return strings.Join(sections, "\n\n"), nil
}

type updateInput struct {
	ID          string    `json:"id"`
	Title       *string   `json:"title"`
	Description *string   `json:"description"`
	Status      *string   `json:"status"`
	Priority    *string   `json:"priority"`
	ExternalURL *string   `json:"externalUrl"`
	Tags        *[]string `json:"tags"`
}

func (in updateInput) params(taskID string) localtask.UpdateParams {
	params := localtask.UpdateParams{
		ID: taskID, Title: in.Title, Description: in.Description, ExternalURL: in.ExternalURL, Tags: in.Tags,
	}
	if in.Status != nil {
		status := localtask.Status(*in.Status)
		params.Status = &status
	}
	if in.Priority != nil {
		priority := localtask.Priority(*in.Priority)
		params.Priority = &priority
	}
	return params
}

type linkInput struct {
	ID          string `json:"id"`
	WorkspaceID string `json:"workspaceId"`
}

type readInput struct {
	ID       string `json:"id"`
	Document string `json:"document"`
}

type writeInput struct {
	ID       string `json:"id"`
	Document string `json:"document"`
	Content  string `json:"content"`
}

type appendInput struct {
	ID      string `json:"id"`
	Content string `json:"content"`
}

type finishInput struct {
	ID      string `json:"id"`
	Outcome string `json:"outcome"`
}

// decode reads a tool's input; the schema already checked its shape.
func decode[T any](raw json.RawMessage) (T, error) {
	var in T
	if err := json.Unmarshal(raw, &in); err != nil {
		return in, fmt.Errorf("decode params: %w", err)
	}
	return in, nil
}
