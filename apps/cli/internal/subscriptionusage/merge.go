package subscriptionusage

import "slices"

// change says what a reading changed in its family's snapshot.
type change int

const (
	// changeNone: the reading was dropped, or only the check time moved,
	// which the frontend does not show.
	changeNone change = iota
	// changeReadTime: the usage was read again with the same content, so
	// only ObservedAt moved.
	changeReadTime
	// changeContent: anything the frontend shows besides the read time.
	changeContent
)

// apply folds a reading into its family's snapshot. Every source reads the
// same account, so the newest reading wins whatever its source: a reading
// older than the snapshot's usage is dropped. A reading without windows or a
// balance records the check's outcome and keeps the usage read before.
// The returned change says how much of that the frontend needs to hear.
func apply(current Snapshot, reading Reading) (Snapshot, change) {
	if reading.At.Before(ParseTime(current.ObservedAt)) {
		return current, changeNone
	}
	next := current
	next.Family = reading.Family
	next.Status = reading.Status
	next.Message = reading.Message
	next.CheckedAt = FormatTime(reading.At)
	if reading.hasUsage() {
		next.Source = reading.Source
		next.Windows = reading.Windows
		next.Balance = reading.Balance
		if reading.Partial {
			next.Windows = mergeWindows(current.Windows, reading.Windows)
		}
		next.ObservedAt = FormatTime(reading.At)
		if reading.Plan != "" {
			next.Plan = reading.Plan
		}
		if reading.Credits != nil { // the status line reports none; keep what the poll read
			next.Credits = reading.Credits
		}
	}
	if next.Windows == nil { // the wire's windows is a list, never null
		next.Windows = []Window{}
	}
	return next, compare(current, next)
}

func compare(current, next Snapshot) change {
	switch {
	case !sameContent(current, next):
		return changeContent
	case next.ObservedAt != current.ObservedAt:
		return changeReadTime
	default:
		return changeNone
	}
}

// mergeWindows updates the windows a partial reading reports, matched by
// kind and model, keeps the others in place, and appends the new ones.
func mergeWindows(current, reported []Window) []Window {
	merged := slices.Clone(current)
	for _, window := range reported {
		index := slices.IndexFunc(merged, func(known Window) bool {
			return known.Kind == window.Kind && known.Model == window.Model
		})
		if index < 0 {
			merged = append(merged, window)
		} else {
			merged[index] = window
		}
	}
	return merged
}

// sameContent compares everything but the times.
func sameContent(a, b Snapshot) bool {
	return a.Family == b.Family && a.Source == b.Source && a.Plan == b.Plan &&
		a.Status == b.Status && a.Message == b.Message &&
		slices.Equal(a.Windows, b.Windows) && sameCredits(a.Credits, b.Credits) &&
		sameBalance(a.Balance, b.Balance)
}

func sameBalance(a, b *Balance) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Available == b.Available && slices.Equal(a.Currencies, b.Currencies)
}

func sameCredits(a, b *Credits) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}
