package scanner

import (
	"bufio"
	"context"
	"encoding/json"
	"os"
	"testing"
	"time"
)

func TestLiveCodexActivityCounts(t *testing.T) {
	sessionPath := "/Users/zhex/.codex/sessions/2025/12/29/" +
		"rollout-2025-12-29T17-14-41-019b6850-c067-7c70-a1a4-8182a2a5ab63.jsonl"
	if _, err := os.Stat(sessionPath); os.IsNotExist(err) {
		t.Skip("codex live session not present")
	}

	buckets := make(map[hourlyKey]*hourlyAccumulator)
	states := make(map[string]*codexSessionState)
	input := Input{RunID: "live-codex", IngestedAt: time.Now().UnixMilli()}
	if err := scanCodexSessionFile(context.Background(), sessionPath, input, nil, states, buckets); err != nil {
		t.Fatalf("scanCodexSessionFile: %v", err)
	}

	scannerTurns, scannerTools, scannerSkills := sumActivityCounts(buckets)
	groundTurns, groundTools, groundSkills, err := directCodexActivityCounts(sessionPath)
	if err != nil {
		t.Fatalf("directCodexActivityCounts: %v", err)
	}

	t.Logf("codex scanner: turns=%d tools=%d skills=%d", scannerTurns, scannerTools, scannerSkills)
	t.Logf("codex direct: turns=%d tools=%d skills=%d", groundTurns, groundTools, groundSkills)

	if scannerTurns != groundTurns || scannerTools != groundTools || scannerSkills != groundSkills {
		t.Fatalf(
			"codex mismatch scanner=(%d,%d,%d) direct=(%d,%d,%d)",
			scannerTurns,
			scannerTools,
			scannerSkills,
			groundTurns,
			groundTools,
			groundSkills,
		)
	}
}

func directCodexActivityCounts(sessionPath string) (int64, int64, int64, error) {
	fileHandle, err := os.Open(sessionPath)
	if err != nil {
		return 0, 0, 0, err
	}
	defer fileHandle.Close()

	scanner := bufio.NewScanner(fileHandle)
	scanner.Buffer(make([]byte, 0, 64*1024), maxTokenUsageScanLineBytes)
	var turns int64
	var tools int64
	var skills int64
	for scanner.Scan() {
		var top map[string]any
		if err := json.Unmarshal(scanner.Bytes(), &top); err != nil {
			continue
		}
		if getString(top, "type") != "response_item" {
			continue
		}
		payload, _ := top["payload"].(map[string]any)
		if payload == nil {
			continue
		}
		switch getString(payload, "type") {
		case "message":
			if getString(payload, "role") != "user" {
				continue
			}
			text := getCodexInputTextFromContent(payload["content"])
			if shouldSkipCodexUserText(text) {
				continue
			}
			turns++
		case "function_call", "custom_tool_call":
			tools++
		}
	}
	if err := scanner.Err(); err != nil {
		return 0, 0, 0, err
	}
	return turns, tools, skills, nil
}
