package entry

func validEntry(slug string) Entry {
	return Entry{
		Slug:    slug,
		Type:    TypeDecision,
		Title:   "Squash merge on main",
		Created: "2026-12-01",
		Updated: "2026-12-04",
		Source:  "session 019e",
		Status:  StatusActive,
		Body:    "Main takes squash merges only. Why: one commit per change.",
	}
}
