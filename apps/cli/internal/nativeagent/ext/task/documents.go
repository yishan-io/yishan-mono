package task

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/localtask"
)

func (o operations) runRead(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[readInput](raw)
	if err != nil {
		return "", nil, err
	}
	document := in.Document
	if document == "" {
		document = "task"
	}
	found, err := o.get(ctx, in.ID)
	if err != nil {
		return "", nil, err
	}
	details := map[string]any{"id": in.ID, "document": document}
	if document == "task" {
		return localtask.FormatBrief(found), details, nil
	}
	read, err := o.backend.ReadDocument(ctx, localtask.ReadDocumentParams{ID: found.ID, Document: document})
	return read.Content, details, err
}

func (o operations) runWrite(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[writeInput](raw)
	if err != nil {
		return "", nil, err
	}
	found, err := o.get(ctx, in.ID)
	if err != nil {
		return "", nil, err
	}
	_, err = o.backend.WriteDocument(ctx, localtask.WriteDocumentParams{
		ID: found.ID, Document: in.Document, Content: in.Content,
	})
	text := fmt.Sprintf("Wrote %s.md for task %s.", in.Document, in.ID)
	return text, map[string]any{"id": in.ID, "document": in.Document}, err
}

func (o operations) runAppend(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[appendInput](raw)
	if err != nil {
		return "", nil, err
	}
	found, err := o.get(ctx, in.ID)
	if err != nil {
		return "", nil, err
	}
	_, err = o.backend.AppendNote(ctx, localtask.AppendNoteParams{ID: found.ID, Content: in.Content})
	return "Appended a note to task " + in.ID + ".", map[string]any{"id": in.ID}, err
}

func (o operations) runFinish(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[finishInput](raw)
	if err != nil {
		return "", nil, err
	}
	found, err := o.get(ctx, in.ID)
	if err != nil {
		return "", nil, err
	}
	finished, err := o.backend.Finish(ctx, localtask.FinishParams{ID: found.ID, Outcome: in.Outcome})
	return "Finished task " + in.ID + ".", map[string]any{"id": in.ID, "status": finished.Status}, err
}

func (o operations) runTemplate(ctx context.Context, _ json.RawMessage) (string, any, error) {
	templates, err := o.backend.GetTaskTemplates(ctx, struct{}{})
	if err != nil {
		return "", nil, err
	}
	details := map[string]any{"agentDefaultId": templates.AgentDefaultID}
	if len(templates.Templates) == 0 {
		return "No task templates available.", details, nil
	}
	template := templates.Templates[0]
	for _, candidate := range templates.Templates {
		if candidate.ID == templates.AgentDefaultID {
			template = candidate
			break
		}
	}
	details["template"] = template
	return "Agent default template: " + template.Name + "\n\n" + template.Content, details, nil
}

func taskLines(tasks []localtask.Task) string {
	if len(tasks) == 0 {
		return "No tasks found."
	}
	lines := make([]string, 0, len(tasks))
	for _, task := range tasks {
		lines = append(lines, fmt.Sprintf("%s — %s — %s", task.ID, task.Status, task.Title))
	}
	return strings.Join(lines, "\n")
}
