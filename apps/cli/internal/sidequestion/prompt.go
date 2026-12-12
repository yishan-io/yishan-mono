package sidequestion

import "strings"

// explainQuestion stands for an empty question about a quote.
const explainQuestion = "Explain this."

const answerStyle = "Answer in the language of my question; if I only gave a quote, use the language I write in " +
	"in this conversation. Use short, plain sentences. Add a mermaid diagram only when you explain a flow or a " +
	"structure that is easier to see than to read."

// buildPrompt words a question for the agent. The quote goes with every
// question, as the conversation may have been compacted since.
func buildPrompt(question string, quote *Quote) string {
	var prompt strings.Builder
	if quote != nil {
		prompt.WriteString("My question is about this part of the conversation:\n\n<quote>\n")
		prompt.WriteString(quote.Text)
		prompt.WriteString("\n</quote>\n\n")
	}
	prompt.WriteString(questionText(question))
	prompt.WriteString("\n\n")
	prompt.WriteString(answerStyle)
	return prompt.String()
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
