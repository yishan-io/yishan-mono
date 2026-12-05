package task

import (
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
)

func TestTheGuideJoinsThePromptAfterEarlierSections(t *testing.T) {
	earlier := "remembered"
	options := &extension.BuildSystemPromptOptions{Sections: &ai.OrderedSections{{Name: "memory", Value: &earlier}}}
	ctx := extension.WithBeforeAgentStartOptions(t.Context(), options)
	if _, err := addGuide(ctx, extension.BeforeAgentStartEvent{}); err != nil {
		t.Fatal(err)
	}
	sections := *options.Sections
	if len(sections) != 2 || sections[0].Name != "memory" || sections[1].Name != SectionName {
		t.Fatalf("sections = %+v", sections)
	}
	if got := *sections[1].Value; got != Guide() || !strings.Contains(got, "task_finish") {
		t.Fatalf("guide section = %q", got)
	}
}
