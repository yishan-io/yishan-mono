package sidequestion

import (
	"fmt"
	"strconv"
	"strings"
)

// explainQuestion stands for an empty question about a quote.
const explainQuestion = "Explain this."

const answerStyle = "Answer in the language of my question; if I only gave a quote, use the language I write in " +
	"in this conversation. Use short, plain sentences. Add a mermaid diagram only when you explain a flow or a " +
	"structure that is easier to see than to read."

// buildPrompt words a question for the agent. The quote goes with every
// question, as the conversation may have been compacted since.
func buildPrompt(question string, quote *Quote) string {
	var prompt strings.Builder
	switch {
	case quote != nil && quote.File != nil:
		writeCodeQuote(&prompt, quote)
	case quote != nil:
		prompt.WriteString("My question is about this part of the conversation:\n\n<quote>\n")
		prompt.WriteString(quote.Text)
		prompt.WriteString("\n</quote>\n\n")
	}
	prompt.WriteString(questionText(question))
	prompt.WriteString("\n\n")
	prompt.WriteString(answerStyle)
	return prompt.String()
}

// writeCodeQuote words lines selected in a diff of the workspace: where they
// are, and the diff text, whose lines start with "+" when added and "-" when
// removed.
func writeCodeQuote(prompt *strings.Builder, quote *Quote) {
	file := quote.File
	fmt.Fprintf(prompt, "My question is about %s of %s, %s, in this diff of the workspace:\n\n",
		lineRange(file.StartLine, file.EndLine), file.Path, sideWords(file))
	prompt.WriteString("<diff>\n")
	prompt.WriteString(quote.Text)
	prompt.WriteString("\n</diff>\n\n")
}

func lineRange(start, end int) string {
	if start == end {
		return "line " + strconv.Itoa(start)
	}
	return fmt.Sprintf("lines %d-%d", start, end)
}

func sideWords(file *QuoteFile) string {
	verb := "as they are"
	if file.StartLine == file.EndLine {
		verb = "as it is"
	}
	if file.Side == SideOld {
		return verb + " before the change"
	}
	return verb + " after the change"
}

func questionText(question string) string {
	if question == "" {
		return explainQuestion
	}
	return question
}

// answered are the exchanges a follow-up builds on.
func answered(exchanges []Exchange) []Answered {
	var earlier []Answered
	for _, exchange := range exchanges {
		if exchange.State == StateDone {
			earlier = append(earlier, Answered{Question: questionText(exchange.Question), Answer: exchange.Answer})
		}
	}
	return earlier
}
