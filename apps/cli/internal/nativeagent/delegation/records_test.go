package delegation

import (
	"errors"
	"testing"

	"yishan/apps/cli/internal/nativeagent/session"
)

func TestReadParent_ReturnsTheLatestLink(t *testing.T) {
	log := &memoryLog{}
	if _, ok, err := ReadParent(t.Context(), log); ok || err != nil {
		t.Fatalf("empty log: ok = %v, err = %v", ok, err)
	}
	first := ParentLink{ParentSessionID: "p", ParentCWD: "/work", RunID: "r1", Role: "explore",
		Placement: PlacementInline, Relation: RelationOwned}
	second := first
	second.RunID = "r2"
	mustRecord(t, RecordParent(log, first))
	mustRecord(t, RecordParent(log, second))
	link, ok, err := ReadParent(t.Context(), log)
	if err != nil || !ok || link != second {
		t.Fatalf("ReadParent = %+v, %v, %v", link, ok, err)
	}
}

func TestRecord_PassesTheSessionsError(t *testing.T) {
	log := &memoryLog{failing: session.ErrSessionClosed}
	if err := RecordStart(log, start("a")); !errors.Is(err, session.ErrSessionClosed) {
		t.Fatalf("err = %v", err)
	}
}
