package upgrade

// LayoutCheck compares the layout of a home with the one this build reads.
type LayoutCheck struct {
	Layout        int  `json:"layout"`
	CurrentLayout int  `json:"currentLayout"`
	NeedsUpgrade  bool `json:"needsUpgrade"`
}

// CheckLayout reads the layout marker of home. It changes nothing, so a
// caller can run it before every daemon start.
func CheckLayout(home string) (LayoutCheck, error) {
	marker, _, err := ReadMarker(home)
	if err != nil {
		return LayoutCheck{}, err
	}
	return LayoutCheck{
		Layout:        marker.Layout,
		CurrentLayout: CurrentLayout,
		NeedsUpgrade:  marker.Layout < CurrentLayout,
	}, nil
}
