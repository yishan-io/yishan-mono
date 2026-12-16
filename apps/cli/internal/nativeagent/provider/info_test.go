package provider

import (
	"maps"
	"slices"
	"testing"

	"github.com/Pi-in-Go/PiG/ai"
)

func TestInfoOfThinkingLevels(t *testing.T) {
	value := func(v string) *string { return &v }
	tests := []struct {
		name   string
		model  ai.Model
		levels []string
		labels map[string]string
	}{
		{
			name: "mapped model drops null and unmapped extended levels, names provider values",
			model: ai.Model{ProviderMeta: ai.ProviderMetadata{Reasoning: true}, ThinkingLevelMap: ai.ThinkingLevelMap{
				ai.ThinkingOff: value("none"), ai.ThinkingMinimal: nil, ai.ThinkingXHigh: value("xhigh"),
			}},
			levels: []string{"off", "low", "medium", "high", "xhigh"},
			labels: map[string]string{"off": "none"},
		},
		{
			name: "merged pair keeps both canonical levels under one provider value",
			model: ai.Model{ProviderMeta: ai.ProviderMetadata{Reasoning: true}, ThinkingLevelMap: ai.ThinkingLevelMap{
				ai.ThinkingMinimal: value("low"), ai.ThinkingLow: value("low"),
			}},
			levels: []string{"off", "minimal", "low", "medium", "high"},
			labels: map[string]string{"minimal": "low"},
		},
		{
			name:   "reasoning model without a map",
			model:  ai.Model{ProviderMeta: ai.ProviderMetadata{Reasoning: true}},
			levels: []string{"off", "minimal", "low", "medium", "high"},
		},
		{name: "non-reasoning model", model: ai.Model{}, levels: []string{"off"}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			info := InfoOf(&test.model)
			if !slices.Equal(info.ThinkingLevels, test.levels) {
				t.Errorf("levels = %v, want %v", info.ThinkingLevels, test.levels)
			}
			if !maps.Equal(info.ThinkingLevelLabels, test.labels) {
				t.Errorf("labels = %v, want %v", info.ThinkingLevelLabels, test.labels)
			}
		})
	}
}
