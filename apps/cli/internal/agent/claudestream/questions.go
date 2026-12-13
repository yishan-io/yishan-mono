package claudestream

import (
	"context"
	"encoding/json"
	"strings"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// declinedMessage tells Claude the user would not answer its questions.
const declinedMessage = "The user declined to answer the questions."

// askInput is AskUserQuestion's input.
type askInput struct {
	Questions []askQuestion `json:"questions"`
}

type askQuestion struct {
	Question    string      `json:"question"`
	Header      string      `json:"header"`
	Options     []askOption `json:"options"`
	MultiSelect bool        `json:"multiSelect"`
}

type askOption struct {
	Label       string `json:"label"`
	Description string `json:"description"`
}

// answerQuestions asks AskUserQuestion's questions as one set and allows the
// call with the answers in its input, keyed by question text. A dismissed set
// denies the call.
func answerQuestions(ctx context.Context, port ui.Port, req canUseTool) map[string]any {
	var input askInput
	if json.Unmarshal(req.Input, &input) != nil || len(input.Questions) == 0 {
		return denial("Yishan could not read the questions.")
	}
	questions := make([]ui.Question, 0, len(input.Questions))
	for _, question := range input.Questions {
		questions = append(questions, toUIQuestion(question))
	}
	answers, err := port.Ask(ctx, questions...)
	if err != nil {
		return released(ctx)
	}
	if len(answers) != len(questions) {
		return denial("Yishan could not read the answers.")
	}
	texts := make(map[string]string, len(answers))
	for i, answer := range answers {
		value, ok := answerText(answer)
		if !ok {
			return denial(declinedMessage)
		}
		texts[input.Questions[i].Question] = value
	}
	updated, err := withAnswers(req.Input, texts)
	if err != nil {
		return denial("Yishan could not send the answers.")
	}
	return allowance(updated, nil)
}

func toUIQuestion(question askQuestion) ui.Question {
	out := ui.Question{
		Kind: ui.KindChoice, Text: question.Question, Context: question.Header,
		AllowMultiple: question.MultiSelect, AllowFreeform: true,
	}
	for _, option := range question.Options {
		out.Options = append(out.Options, ui.Option{Title: option.Label, Description: option.Description})
	}
	if len(out.Options) == 0 {
		out.Kind = ui.KindText
	}
	return out
}

// answerText is one question's answer as Claude reads it: the chosen labels
// joined by ", ", or the user's own text.
func answerText(answer ui.Answer) (string, bool) {
	if answer.Cancelled {
		return "", false
	}
	if len(answer.Selections) > 0 {
		return strings.Join(answer.Selections, ", "), true
	}
	text := strings.TrimSpace(answer.Text)
	return text, text != ""
}

// withAnswers returns the input with its answers added, every other field
// kept as Claude sent it.
func withAnswers(input json.RawMessage, answers map[string]string) (json.RawMessage, error) {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(input, &fields); err != nil {
		return nil, err
	}
	encoded, err := json.Marshal(answers)
	if err != nil {
		return nil, err
	}
	fields["answers"] = encoded
	return json.Marshal(fields)
}
