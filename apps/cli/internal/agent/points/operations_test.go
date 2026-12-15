package points

import "testing"

func turns() []Turn {
	return []Turn{
		{ID: "e1", Role: RoleUser, Text: "实际我可以开多个agent tab，也可以开多个terminal"},
		{ID: "e2", Role: RoleAssistant, Text: "我建议**在 sheet 里往下一层看 diff**。要不要这样改？"},
		{ID: "e3", Role: RoleUser, Text: "可以"},
	}
}

func TestApply_checksTheQuoteAgainstTheMessage(t *testing.T) {
	cases := []struct {
		name    string
		op      operation
		applied bool
		message string
	}{
		{"half-width punctuation and markdown", operation{Op: "create", Title: "t", Message: "m2",
			Quote: "在 sheet 里往下一层看 diff"}, true, "e2"},
		{"full-width comma copied as a comma", operation{Op: "create", Title: "t", Message: "m1",
			Quote: "agent tab,也可以开多个terminal"}, true, "e1"},
		{"wrong message, quote in one new message", operation{Op: "create", Title: "t", Message: "m3",
			Quote: "要不要这样改"}, true, "e2"},
		{"short reply quoted whole", operation{Op: "create", Title: "t", Message: "m3", Quote: "可以"}, true, "e3"},
		{"short piece of a longer message", operation{Op: "create", Title: "t", Message: "m2", Quote: "往下"},
			false, ""},
		{"quote not in the chat", operation{Op: "create", Title: "t", Message: "m2", Quote: "merge the PR now"},
			false, ""},
		{"unknown message", operation{Op: "create", Title: "t", Message: "m9", Quote: "nowhere at all"}, false, ""},
		{"no title", operation{Op: "create", Message: "m3", Quote: "可以"}, false, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b := newBatch(turns(), nil, 1)
			rejected := b.apply([]operation{tc.op})
			if got := rejected == 0; got != tc.applied {
				t.Fatalf("applied = %v, want %v", got, tc.applied)
			}
			if tc.applied && b.change().Saved[0].MessageID != tc.message {
				t.Fatalf("message = %q, want %q", b.change().Saved[0].MessageID, tc.message)
			}
		})
	}
}

func TestApply_unknownStateIsOpen(t *testing.T) {
	b := newBatch(turns(), nil, 1)
	b.apply([]operation{{Op: "create", Title: "t", State: "done", Message: "m3", Quote: "可以"}})
	if got := b.change().Saved[0].State; got != StateOpen {
		t.Fatalf("state = %q, want open", got)
	}
}

func TestApply_onlyTheUserBringsADismissedPointBack(t *testing.T) {
	list := []Point{{ID: "a", Title: "diff", State: StateWaiting, DismissedAt: 5}}
	b := newBatch(turns(), list, 9)
	if rejected := b.apply([]operation{{Op: "update", ID: "p1", State: StateSettled, Message: "m2",
		Quote: "要不要这样改"}}); rejected != 1 {
		t.Fatalf("an assistant message revived a dismissed point")
	}
	b.apply([]operation{{Op: "update", ID: "p1", State: StateSettled, Message: "m3", Quote: "可以"}})
	got := b.change().Saved[0]
	if got.DismissedAt != 0 || got.State != StateSettled || got.MessageID != "e3" {
		t.Fatalf("point = %+v, want shown and settled from e3", got)
	}
}

func TestApply_mergeKeepsTheLeastSettledStateAndSkipsDismissed(t *testing.T) {
	list := []Point{
		{ID: "a", Title: "one", State: StateSettled},
		{ID: "b", Title: "two", State: StateWaiting},
		{ID: "c", Title: "three", State: StateOpen, DismissedAt: 3},
	}
	b := newBatch(nil, list, 9)
	b.apply([]operation{{Op: "merge", Into: "p1", IDs: []string{"p1", "p2", "p3"}, Title: "both"}})
	change := b.change()
	if len(change.Removed) != 1 || change.Removed[0] != "b" {
		t.Fatalf("removed = %v, want [b]", change.Removed)
	}
	if len(change.Saved) != 1 || change.Saved[0].State != StateWaiting || change.Saved[0].Title != "both" {
		t.Fatalf("saved = %+v, want a waiting point named both", change.Saved)
	}
	if b.visible() != 1 {
		t.Fatalf("visible = %d, want 1 (the dismissed point is not counted)", b.visible())
	}
}

func TestParseOperations_toleratesAFence(t *testing.T) {
	ops, err := parseOperations("```json\n{\"operations\":[{\"op\":\"create\",\"title\":\"x\"}]}\n```")
	if err != nil || len(ops) != 1 || ops[0].Title != "x" {
		t.Fatalf("ops = %+v, err = %v", ops, err)
	}
}

func TestParseRef(t *testing.T) {
	cases := map[string]Ref{
		"YISHA-574":                            {Kind: FactTask, Task: "YISHA-574"},
		"yisha-574":                            {Kind: FactTask, Task: "YISHA-574"},
		"#714":                                 {Kind: FactPullRequest, Number: 714},
		"PR 714":                               {Kind: FactPullRequest, Number: 714},
		"a3a0ef94-e867-4114-8c07-207f5e4d92bd": {Kind: FactTask, Task: "a3a0ef94-e867-4114-8c07-207f5e4d92bd"},
		"ED54DFC6":                             {Kind: FactTask, Task: "ed54dfc6"},
	}
	for ref, want := range cases {
		if got, ok := ParseRef(ref); !ok || got != want {
			t.Errorf("ParseRef(%q) = %+v, %v; want %+v", ref, got, ok, want)
		}
	}
	for _, ref := range []string{"", "mobile plan", "decaf"} {
		if _, ok := ParseRef(ref); ok {
			t.Errorf("ParseRef(%q) parsed", ref)
		}
	}
}
